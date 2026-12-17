const RegistrationRequest = require('../models/RegistrationRequest');
const LoanRequest = require('../models/LoanRequest');
const Installment = require('../models/Installment');

const formatDateDDMMYYYY = (dateValue) => {
    if (!dateValue) return '';
    const d = new Date(dateValue);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' });
};

// @desc    Get per-user actionable admin notifications
// @route   GET /api/notifications/admin
// @access  Private/Admin
const getAdminNotifications = async (req, res, next) => {
    try {
        const notifications = [];
        const dateThreshold = new Date();
        dateThreshold.setDate(dateThreshold.getDate() + 3);

        const [pendingRegistrations, pendingLoanRequests, upiClaimedInstallments, urgentInstallments] = await Promise.all([
            RegistrationRequest.find({ status: 'PENDING' })
                .sort({ createdAt: -1 })
                .limit(30),
            LoanRequest.find({ status: 'PENDING' })
                .populate('customer', 'name customerId')
                .sort({ updatedAt: -1, createdAt: -1 })
                .limit(30),
            Installment.find({
                status: { $ne: 'PAID' },
                customerPaidByUpi: true
            })
                .populate('customer', 'name customerId')
                .sort({ customerPaidByUpiAt: -1, updatedAt: -1 })
                .limit(40)
                .lean(),
            Installment.find({
                status: { $in: ['PENDING', 'OVERDUE'] },
                dueDate: { $lte: dateThreshold },
                customerPaidByUpi: { $ne: true }
            })
                .populate('customer', 'name customerId')
                .sort({ dueDate: 1 })
                .limit(35)
                .lean()
        ]);

        // 1. Customer Reported "Completed by UPI" (Highest Priority)
        for (const inst of upiClaimedInstallments) {
            const custName = inst.customer?.name || 'Customer';
            const custCode = inst.customer?.customerId || '';
            const totalDue = (inst.amount || 0) + (inst.fine || 0);
            const hasCustomQr = inst.customQrAmount !== null && inst.customQrAmount !== undefined;
            const amountLabel = hasCustomQr
                ? (inst.customQrAmount === 0 ? `₹${totalDue} (Open QR)` : `QR ₹${inst.customQrAmount} / Due ₹${totalDue}`)
                : `₹${totalDue}`;
            const dueStr = formatDateDDMMYYYY(inst.dueDate);
            const stamp = inst.customerPaidByUpiAt ? new Date(inst.customerPaidByUpiAt).getTime() : '';

            notifications.push({
                id: `upi_${inst._id}_${stamp}`,
                type: 'upi_claimed',
                priority: 1,
                title: `${custName}${custCode ? ` (${custCode})` : ''} — Completed by UPI`,
                message: `${amountLabel} • Due ${dueStr}${inst.customerUpiNote ? ` • Ref: ${inst.customerUpiNote}` : ''}`,
                customerName: custName,
                customerCode: custCode,
                actionTab: 'customers',
                targetCustomerId: inst.customer?._id || inst.customer,
                targetLoanId: inst.loan,
                targetInstallmentId: inst._id,
                createdAt: inst.customerPaidByUpiAt || inst.updatedAt
            });
        }

        // 2 & 3. Pending Loan Requests & Cancellation Requests (Per User)
        for (const reqDoc of pendingLoanRequests) {
            const custName = reqDoc.customer?.name || 'Customer';
            const custCode = reqDoc.customer?.customerId || '';

            if (reqDoc.cancellationRequested) {
                const stamp = reqDoc.updatedAt ? new Date(reqDoc.updatedAt).getTime() : '';
                notifications.push({
                    id: `loan_cancel_${reqDoc._id}_${stamp}`,
                    type: 'loan_cancel',
                    priority: 2,
                    title: `${custName}${custCode ? ` (${custCode})` : ''} — Loan Cancel Request`,
                    message: `Requested ₹${reqDoc.requestedAmount} (${reqDoc.requestedDuration})`,
                    customerName: custName,
                    customerCode: custCode,
                    actionTab: 'loans',
                    targetRequestId: reqDoc._id,
                    targetCustomerId: reqDoc.customer?._id || reqDoc.customer,
                    createdAt: reqDoc.updatedAt || reqDoc.createdAt
                });
            } else {
                notifications.push({
                    id: `loan_req_${reqDoc._id}`,
                    type: 'loan',
                    priority: 3,
                    title: `${custName}${custCode ? ` (${custCode})` : ''} — New Loan Request`,
                    message: `₹${reqDoc.requestedAmount} (${reqDoc.requestedDuration})${reqDoc.reason ? ` • ${reqDoc.reason}` : ''}`,
                    customerName: custName,
                    customerCode: custCode,
                    actionTab: 'loans',
                    targetRequestId: reqDoc._id,
                    targetCustomerId: reqDoc.customer?._id || reqDoc.customer,
                    createdAt: reqDoc.createdAt
                });
            }
        }

        // 4. Pending Customer Registrations (Per Applicant)
        for (const reg of pendingRegistrations) {
            notifications.push({
                id: `reg_${reg._id}`,
                type: 'registration',
                priority: 4,
                title: `New Registration: ${reg.name}`,
                message: `Mobile: ${reg.mobileNumber || reg.whatsappNumber || '-'} • Applied ${formatDateDDMMYYYY(reg.createdAt)}`,
                customerName: reg.name,
                actionTab: 'registrations',
                targetRegistrationId: reg._id,
                createdAt: reg.createdAt
            });
        }

        // 5. Overdue & Due Soon Installments (Per Customer / Installment)
        for (const inst of urgentInstallments) {
            const custName = inst.customer?.name || 'Customer';
            const custCode = inst.customer?.customerId || '';
            const totalDue = (inst.amount || 0) + (inst.fine || 0);
            const dueStr = formatDateDDMMYYYY(inst.dueDate);
            const isOverdue = inst.status === 'OVERDUE';

            notifications.push({
                id: `inst_${inst._id}_${inst.status}_${inst.fine || 0}`,
                type: 'installment',
                priority: isOverdue ? 5 : 6,
                isOverdue,
                title: `${custName}${custCode ? ` (${custCode})` : ''} — ${isOverdue ? 'Overdue' : 'Due Soon'}`,
                message: `₹${totalDue} due ${dueStr}${inst.fine > 0 ? ` (incl. ₹${inst.fine} fine)` : ''}`,
                customerName: custName,
                customerCode: custCode,
                actionTab: 'customers',
                targetCustomerId: inst.customer?._id || inst.customer,
                targetLoanId: inst.loan,
                targetInstallmentId: inst._id,
                createdAt: inst.dueDate
            });
        }

        notifications.sort((a, b) => {
            if (a.priority !== b.priority) return a.priority - b.priority;
            if (a.type === 'installment' && b.type === 'installment') {
                return new Date(a.createdAt) - new Date(b.createdAt);
            }
            return new Date(b.createdAt) - new Date(a.createdAt);
        });

        res.json(notifications);
    } catch (error) {
        next(error);
    }
};

module.exports = {
    getAdminNotifications
};
