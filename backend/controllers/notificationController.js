const RegistrationRequest = require('../models/RegistrationRequest');
const LoanRequest = require('../models/LoanRequest');
const Installment = require('../models/Installment');

// @desc    Get admin notifications (smart aggregated)
// @route   GET /api/notifications/admin
// @access  Private/Admin
const getAdminNotifications = async (req, res, next) => {
    try {
        const notifications = [];
        const dateThreshold = new Date();
        dateThreshold.setDate(dateThreshold.getDate() + 3);

        const [pendingRegistrations, pendingLoans, urgentInstallments] = await Promise.all([
            RegistrationRequest.countDocuments({ status: 'PENDING' }),
            LoanRequest.countDocuments({ status: 'PENDING' }),
            Installment.countDocuments({
                status: { $in: ['PENDING', 'OVERDUE'] },
                dueDate: { $lte: dateThreshold }
            })
        ]);

        // 1. Pending Registrations
        if (pendingRegistrations > 0) {
            notifications.push({
                id: 'notif_reg',
                type: 'registration',
                count: pendingRegistrations,
                message: `${pendingRegistrations} New Customer Registration Request(s)`,
                actionTab: 'registrations'
            });
        }

        // 2. Pending Loan Requests
        if (pendingLoans > 0) {
            notifications.push({
                id: 'notif_loan',
                type: 'loan',
                count: pendingLoans,
                message: `${pendingLoans} New Loan Request(s) Pending`,
                actionTab: 'loans'
            });
        }

        // 3. Upcoming and Overdue Installments (due in <= 3 days or already overdue)
        if (urgentInstallments > 0) {
            notifications.push({
                id: 'notif_inst',
                type: 'installment',
                count: urgentInstallments,
                message: `${urgentInstallments} Installment(s) Overdue or Due Soon`,
                actionTab: 'customers'
            });
        }

        res.json(notifications);
    } catch (error) {
        next(error);
    }
};

module.exports = {
    getAdminNotifications
};
