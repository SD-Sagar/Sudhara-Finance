const Installment = require('../models/Installment');
const Loan = require('../models/Loan');
const Customer = require('../models/Customer');
// const sendEmail = require('../utils/sendEmail');
const sendEmail = async () => {}; // NODEMAILER DISABLED AS REQUESTED

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const MS_PER_DAY = 1000 * 3600 * 24;

// Convert any Date or ISO date string into an IST calendar day index (timezone-safe)
const getIstDayNumber = (dateInput) => {
    const d = new Date(dateInput);
    if (Number.isNaN(d.getTime())) return null;
    return Math.floor((d.getTime() + IST_OFFSET_MS) / MS_PER_DAY);
};

// In-memory lock map so concurrent requests (e.g. Promise.all) never double-apply overdue penalties
const activeOverdueLocks = new Map();

// @desc    Mark installment as paid
// @route   PUT /api/installments/:id/pay
// @access  Private/Admin
const markInstallmentPaid = async (req, res, next) => {
    try {
        const { paymentMethod, paymentDate } = req.body; // 'Cash' or 'Online'

        const installment = await Installment.findById(req.params.id).populate('loan');
        
        if (!installment) {
            res.status(404);
            return next(new Error('Installment not found'));
        }

        if (installment.status === 'PAID') {
            res.status(400);
            return next(new Error('Installment is already paid'));
        }

        const effectivePaymentDate = paymentDate ? new Date(paymentDate) : new Date();
        installment.status = 'PAID';
        installment.paymentDate = effectivePaymentDate;
        installment.paymentMethod = paymentMethod;
        installment.verifiedBy = req.user._id;

        const paymentDay = getIstDayNumber(effectivePaymentDate);
        const dueDay = getIstDayNumber(installment.dueDate);
        const isPaidOnTime = paymentDay !== null && dueDay !== null && paymentDay <= dueDay;

        const customer = await Customer.findById(installment.customer);
        if (customer) {
            let currentScore = customer.cibilScore ?? 600;
            if (isPaidOnTime) {
                // If admin backdated payment on or before due date, reverse any premature overdue fine/CIBIL
                if (installment.fine > 0 || installment.overdueCibilDeducted > 0) {
                    const restorePoints = installment.overdueCibilDeducted || 0;
                    currentScore = Math.min(800, currentScore + restorePoints);
                    installment.fine = 0;
                    installment.penaltyAppliedDays = 0;
                    installment.overdueCibilDeducted = 0;
                    installment.overdueWaived = true;
                }
                currentScore = Math.min(800, currentScore + 5);
                customer.cibilScore = currentScore;
                await customer.save();
            }
        }

        await installment.save();

        // Update Loan
        const loan = await Loan.findById(installment.loan._id);
        loan.completedInstallments += 1;

        if (loan.completedInstallments >= loan.totalInstallments) {
            loan.status = 'COMPLETED';
        }

        await loan.save();

        // Notify customer
        if (customer) {
            await sendEmail({
                email: customer.email,
                subject: 'Shudhara Women Development Organization - Payment Received',
                message: `Dear ${customer.name}, your payment of ${installment.amount} for the installment due on ${new Date(installment.dueDate).toLocaleDateString('en-GB')} has been successfully recorded.`
            });
        }

        res.json({ message: 'Installment marked as paid', installment, loan, cibilScore: customer?.cibilScore });
    } catch (error) {
        next(error);
    }
};

// Internal runner for overdue fines & CIBIL deductions
const runOverdueCheck = async (scope = {}) => {
    const currentDate = new Date();
    const currentIstDay = getIstDayNumber(currentDate);

    const query = {
        status: { $in: ['PENDING', 'OVERDUE'] },
        overdueWaived: { $ne: true },
        dueDate: { $lt: currentDate }
    };
    if (scope.customerId) query.customer = scope.customerId;
    if (scope.loanId) query.loan = scope.loanId;

    const overdueInstallments = await Installment.find(query).populate('loan', 'duration');

    const updatesByCustomer = new Map();
    const updatedInstallments = [];

    for (const installment of overdueInstallments) {
        const dueIstDay = getIstDayNumber(installment.dueDate);
        if (dueIstDay === null) continue;

        const daysOverdue = currentIstDay - dueIstDay;
        // Overdue starts only AFTER the due date calendar day has ended (daysOverdue >= 1)
        if (daysOverdue < 1) continue;

        const isWeekly = installment.loan?.duration?.toLowerCase().includes('week');
        const cycleDays = isWeekly ? 7 : 30;

        // 1..cycleDays days late = 1 cycle, (cycleDays+1)..(2*cycleDays) = 2 cycles, etc.
        const cyclesOverdue = Math.floor((daysOverdue - 1) / cycleDays) + 1;
        const currentPenaltyCycles = installment.penaltyAppliedDays || 0;

        if (cyclesOverdue > currentPenaltyCycles) {
            const cyclesToApply = cyclesOverdue - currentPenaltyCycles;
            installment.penaltyAppliedDays = cyclesOverdue;
            installment.status = 'OVERDUE';
            installment.fine = (installment.fine || 0) + (10 * cyclesToApply);

            const custId = installment.customer ? installment.customer.toString() : null;
            if (custId) {
                if (!updatesByCustomer.has(custId)) updatesByCustomer.set(custId, []);
                updatesByCustomer.get(custId).push({ installment, cyclesToApply });
            }
            updatedInstallments.push(installment);
        }
    }

    // Apply CIBIL deductions once per unique customer to avoid stale-document overwrites
    for (const [custId, items] of updatesByCustomer.entries()) {
        const customer = await Customer.findById(custId);
        if (!customer) continue;

        let score = customer.cibilScore ?? 600;
        for (const { installment, cyclesToApply } of items) {
            const requestedDeduction = 10 * cyclesToApply;
            const nextScore = Math.max(150, score - requestedDeduction);
            const actualDeducted = score - nextScore;
            score = nextScore;
            installment.overdueCibilDeducted = (installment.overdueCibilDeducted || 0) + actualDeducted;
        }
        customer.cibilScore = score;
        await customer.save();
    }

    if (updatedInstallments.length > 0) {
        await Promise.all(updatedInstallments.map((installment) => installment.save()));
    }

    return updatedInstallments.length;
};

// Helper: Check and apply overdue fines & CIBIL deductions automatically (concurrency-safe)
const applyOverdueFinesAndCibil = async (scope = {}) => {
    const lockKey = scope.loanId
        ? `loan:${scope.loanId}`
        : scope.customerId
            ? `cust:${scope.customerId}`
            : 'global';

    if (activeOverdueLocks.has(lockKey)) {
        return activeOverdueLocks.get(lockKey);
    }

    // Also wait if global sweep is running
    if (lockKey !== 'global' && activeOverdueLocks.has('global')) {
        await activeOverdueLocks.get('global');
    }

    const promise = (async () => {
        try {
            return await runOverdueCheck(scope);
        } catch (err) {
            console.error('Error applying overdue fines:', err);
            return 0;
        } finally {
            activeOverdueLocks.delete(lockKey);
        }
    })();

    activeOverdueLocks.set(lockKey, promise);
    return promise;
};

// @desc    Check and update overdue installments (Can be called via cron job, or manually by admin)
// @route   POST /api/installments/check-overdue
// @access  Private/Admin
const checkOverdueInstallments = async (req, res, next) => {
    try {
        const updatedCount = await applyOverdueFinesAndCibil();
        res.json({ message: `Checked overdue installments. Updated: ${updatedCount}` });
    } catch (error) {
        next(error);
    }
};

// @desc    Admin cancels / waives overdue status & fine for a specific unpaid installment
// @route   PUT /api/installments/:id/cancel-overdue
// @access  Private/Admin
const cancelInstallmentOverdue = async (req, res, next) => {
    try {
        const installment = await Installment.findById(req.params.id);
        if (!installment) {
            res.status(404);
            return next(new Error('Installment not found'));
        }

        if (installment.status === 'PAID') {
            res.status(400);
            return next(new Error('Cannot cancel overdue on an already paid installment'));
        }

        if (installment.status !== 'OVERDUE' && (installment.fine || 0) === 0) {
            res.status(400);
            return next(new Error('This installment does not have an active overdue penalty'));
        }

        let updatedCibilScore = null;
        if (installment.customer && (installment.overdueCibilDeducted || 0) > 0) {
            const customer = await Customer.findById(installment.customer);
            if (customer) {
                const currentScore = customer.cibilScore ?? 600;
                customer.cibilScore = Math.min(800, currentScore + installment.overdueCibilDeducted);
                await customer.save();
                updatedCibilScore = customer.cibilScore;
            }
        }

        installment.status = 'PENDING';
        installment.fine = 0;
        installment.penaltyAppliedDays = 0;
        installment.overdueCibilDeducted = 0;
        installment.overdueWaived = true;
        installment.overdueWaivedAt = new Date();
        await installment.save();

        res.json({
            message: 'Overdue cancelled, fine cleared, and deducted CIBIL points restored.',
            installment,
            cibilScore: updatedCibilScore
        });
    } catch (error) {
        next(error);
    }
};

// @desc    Bulk mark installments as paid
// @route   PUT /api/installments/bulk-pay
// @access  Private/Admin
const bulkMarkInstallmentsPaid = async (req, res, next) => {
    try {
        const { installmentIds, paymentMethod, paymentDate } = req.body;
        
        if (!installmentIds || installmentIds.length === 0) {
            res.status(400);
            return next(new Error('No installments selected'));
        }

        const dateToApply = paymentDate ? new Date(paymentDate) : new Date();
        const paymentDay = getIstDayNumber(dateToApply);
        const installments = await Installment.find({ _id: { $in: installmentIds } }).populate('loan');
        
        let customerId = null;
        let cibilDelta = 0;
        let loanIds = new Set();
        let loanCompletedIncrements = {};
        let totalAmount = 0;
        let totalFine = 0;
        let paidCount = 0;

        for (let installment of installments) {
            if (installment.status === 'PAID') continue; // Skip already paid ones to maintain app consistency
            
            installment.status = 'PAID';
            installment.paymentDate = dateToApply;
            installment.paymentMethod = paymentMethod;
            installment.verifiedBy = req.user._id;

            const dueDay = getIstDayNumber(installment.dueDate);
            const isPaidOnTime = paymentDay !== null && dueDay !== null && paymentDay <= dueDay;
            if (isPaidOnTime) {
                if (installment.fine > 0 || installment.overdueCibilDeducted > 0) {
                    cibilDelta += (installment.overdueCibilDeducted || 0);
                    installment.fine = 0;
                    installment.penaltyAppliedDays = 0;
                    installment.overdueCibilDeducted = 0;
                    installment.overdueWaived = true;
                }
                cibilDelta += 5;
            }

            totalAmount += installment.amount || 0;
            totalFine += installment.fine || 0;
            paidCount += 1;

            customerId = installment.customer;
            loanIds.add(installment.loan._id.toString());
            loanCompletedIncrements[installment.loan._id] = (loanCompletedIncrements[installment.loan._id] || 0) + 1;

            await installment.save();
        }

        if (customerId && cibilDelta > 0) {
            const customer = await Customer.findById(customerId);
            if (customer) {
                const currentScore = customer.cibilScore ?? 600;
                customer.cibilScore = Math.min(800, currentScore + cibilDelta);
                await customer.save();
            }
        }

        for (let loanId of loanIds) {
            const loan = await Loan.findById(loanId);
            loan.completedInstallments += loanCompletedIncrements[loanId];
            if (loan.completedInstallments >= loan.totalInstallments) {
                loan.status = 'COMPLETED';
            }
            await loan.save();
        }

        res.json({
            message: `${paidCount} installments marked as paid successfully`,
            paidCount,
            totalAmount,
            totalFine,
            totalPaid: totalAmount + totalFine
        });
    } catch (error) {
        next(error);
    }
};

// @desc    Admin sets or resets custom QR amount for an unpaid installment (does not alter ledger amount/fine)
// @route   PUT /api/installments/:id/qr-amount
// @access  Private/Admin
const setInstallmentQrAmount = async (req, res, next) => {
    try {
        const installment = await Installment.findById(req.params.id);
        if (!installment) {
            res.status(404);
            return next(new Error('Installment not found'));
        }

        if (installment.status === 'PAID') {
            res.status(400);
            return next(new Error('Cannot set QR amount on an already paid installment'));
        }

        const { customQrAmount, reset } = req.body;
        if (reset === true || customQrAmount === null || customQrAmount === '' || customQrAmount === undefined) {
            installment.customQrAmount = null;
        } else {
            const parsed = Number(customQrAmount);
            if (Number.isNaN(parsed) || !Number.isFinite(parsed) || parsed < 0) {
                res.status(400);
                return next(new Error('QR amount must be 0 or a positive number'));
            }
            installment.customQrAmount = Math.round(parsed * 100) / 100;
        }

        await installment.save();
        res.json({
            message: installment.customQrAmount === null
                ? 'Installment QR amount reset to default (installment + fine).'
                : installment.customQrAmount === 0
                    ? 'Installment QR set to Open Amount (₹0 / Free to Edit).'
                    : `Installment QR amount set to ₹${installment.customQrAmount}.`,
            installment
        });
    } catch (error) {
        next(error);
    }
};

// @desc    Customer toggles or updates "Completed by UPI" confirmation on their unlocked unpaid installment
// @route   PUT /api/installments/:id/upi-claimed
// @access  Private/Customer
const reportUpiPayment = async (req, res, next) => {
    try {
        const installment = await Installment.findById(req.params.id);
        if (!installment) {
            res.status(404);
            return next(new Error('Installment not found'));
        }

        if (installment.customer.toString() !== req.user._id.toString()) {
            res.status(403);
            return next(new Error('Not authorized to update this installment'));
        }

        if (installment.status === 'PAID') {
            res.status(400);
            return next(new Error('This installment is already marked as paid'));
        }

        const loanInstallments = await Installment.find({ loan: installment.loan })
            .sort({ dueDate: 1 })
            .select('_id status')
            .lean();
        const targetIndex = loanInstallments.findIndex(
            (item) => item._id.toString() === installment._id.toString()
        );
        const isUnlocked =
            targetIndex === 0 ||
            (targetIndex > 0 && loanInstallments[targetIndex - 1].status === 'PAID');

        if (!isUnlocked) {
            res.status(400);
            return next(new Error('Only your current unlocked installment can be marked as Completed by UPI'));
        }

        const { claimed, note } = req.body;
        const nextClaimed = typeof claimed === 'boolean' ? claimed : !installment.customerPaidByUpi;

        if (nextClaimed) {
            installment.customerPaidByUpi = true;
            installment.customerPaidByUpiAt = new Date();
            if (typeof note === 'string') {
                installment.customerUpiNote = note.trim().slice(0, 120);
            }
        } else {
            installment.customerPaidByUpi = false;
            installment.customerPaidByUpiAt = null;
            installment.customerUpiNote = '';
        }

        await installment.save();

        res.json({
            message: installment.customerPaidByUpi
                ? 'Marked as Completed by UPI. Admin has been notified to verify your payment.'
                : 'Completed by UPI status removed.',
            installment
        });
    } catch (error) {
        next(error);
    }
};

module.exports = {
    markInstallmentPaid,
    checkOverdueInstallments,
    applyOverdueFinesAndCibil,
    cancelInstallmentOverdue,
    bulkMarkInstallmentsPaid,
    setInstallmentQrAmount,
    reportUpiPayment
};
