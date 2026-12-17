const mongoose = require('mongoose');

const installmentSchema = new mongoose.Schema({
    loan: { type: mongoose.Schema.Types.ObjectId, ref: 'Loan', required: true },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true },
    amount: { type: Number, required: true },
    dueDate: { type: Date, required: true },
    status: { type: String, enum: ['PENDING', 'PAID', 'OVERDUE'], default: 'PENDING' },
    paymentDate: { type: Date },
    fine: { type: Number, default: 0 },
    penaltyAppliedDays: { type: Number, default: 0 },
    overdueCibilDeducted: { type: Number, default: 0 },
    overdueWaived: { type: Boolean, default: false },
    overdueWaivedAt: { type: Date, default: null },
    customQrAmount: { type: Number, default: null, min: 0 },
    customerPaidByUpi: { type: Boolean, default: false },
    customerPaidByUpiAt: { type: Date, default: null },
    customerUpiNote: { type: String, trim: true, maxlength: 120, default: '' },
    paymentMethod: { type: String, enum: ['Cash', 'Online'], default: null },
    verifiedBy: { type: String } // Admin who verified (e.g. 'admin')
}, { timestamps: true });

// Compound indexes for fast loan schedules, customer queries, and overdue sweeps
installmentSchema.index({ loan: 1, dueDate: 1 });
installmentSchema.index({ customer: 1, loan: 1, dueDate: 1 });
installmentSchema.index({ status: 1, dueDate: 1 });
installmentSchema.index({ customer: 1, status: 1, dueDate: 1 });
installmentSchema.index({ customerPaidByUpi: 1, status: 1, customerPaidByUpiAt: -1 });

const Installment = mongoose.model('Installment', installmentSchema);
module.exports = Installment;
