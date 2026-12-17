const express = require('express');
const router = express.Router();
const { protect, admin, customer } = require('../middleware/authMiddleware');
const {
    markInstallmentPaid,
    checkOverdueInstallments,
    cancelInstallmentOverdue,
    bulkMarkInstallmentsPaid,
    setInstallmentQrAmount,
    reportUpiPayment
} = require('../controllers/installmentController');

router.put('/bulk-pay', protect, admin, bulkMarkInstallmentsPaid);
router.put('/:id/upi-claimed', protect, customer, reportUpiPayment);
router.put('/:id/pay', protect, admin, markInstallmentPaid);
router.put('/:id/cancel-overdue', protect, admin, cancelInstallmentOverdue);
router.put('/:id/qr-amount', protect, admin, setInstallmentQrAmount);
router.post('/check-overdue', protect, admin, checkOverdueInstallments);

module.exports = router;
