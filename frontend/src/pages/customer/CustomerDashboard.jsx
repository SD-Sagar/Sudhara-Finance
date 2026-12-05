import React, { useState, useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { setCredentials } from '../../features/auth/authSlice';
import api from '../../utils/axiosConfig';
import { useLanguage } from '../../contexts/LanguageContext';
import jsPDF from 'jspdf';

const CustomerDashboard = () => {
  const { t } = useLanguage();
  const dispatch = useDispatch();
  const { userInfo } = useSelector((state) => state.auth);
  const [loans, setLoans] = useState([]);
  const [loanRequests, setLoanRequests] = useState([]);
  const [customerProfile, setCustomerProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showPaymentContact, setShowPaymentContact] = useState(false);
  const [showLoanModal, setShowLoanModal] = useState(false);
  const [loanRequestData, setLoanRequestData] = useState({
    requestedAmount: '',
    reason: '',
    loanType: 'months', // 'months' or 'weeks'
    durationValue: '6' // default
  });
  const [requestStatus, setRequestStatus] = useState('');
  const [activeTab, setActiveTab] = useState('active'); // 'active' or 'pending'

  const [expandedLoans, setExpandedLoans] = useState({});

  const toggleLoan = (loanId) => {
    setExpandedLoans(prev => ({
      ...prev,
      [loanId]: !prev[loanId]
    }));
  };

  const getNextDueInfo = (installments) => {
    const nextInst = installments.find(i => i.status === 'PENDING' || i.status === 'OVERDUE');
    if (!nextInst) return { dateStr: t('all_paid'), totalDue: 0, fine: 0, hasFine: false };
    
    const fine = nextInst.fine || 0;
    const totalDue = nextInst.amount + fine;
    return {
      dateStr: new Date(nextInst.dueDate).toLocaleDateString('en-GB'),
      baseAmount: nextInst.amount,
      fine,
      totalDue,
      hasFine: fine > 0,
      status: nextInst.status
    };
  };

  const getLogoBase64 = () => {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => resolve(null);
      img.src = '/ShudharaIcon.png';
    });
  };

  const handleDownloadReceipt = async (installment, loan) => {
    const doc = new jsPDF();
    const logoData = await getLogoBase64();
    if (logoData) {
      doc.addImage(logoData, 'PNG', 14, 10, 20, 20);
      doc.setGState(new doc.GState({opacity: 0.1}));
      doc.addImage(logoData, 'PNG', 50, 80, 100, 100);
      doc.setGState(new doc.GState({opacity: 1}));
    }

    doc.setFontSize(22);
    doc.setTextColor(103, 60, 28);
    doc.text(`Shudhara Women Development Organization`, 38, 24);
    
    doc.setFontSize(18);
    doc.setTextColor(188, 123, 31);
    doc.text(`Payment Receipt`, 14, 45);

    doc.setFontSize(12);
    doc.setTextColor(0, 0, 0);
    doc.text(`Date of Payment: ${new Date(installment.paymentDate).toLocaleDateString('en-GB')}`, 120, 45);
    
    doc.text(`Customer Name: ${customerProfile?.name || ''}`, 14, 60);
    doc.text(`Customer ID: ${customerProfile?.customerId || ''}`, 14, 67);
    doc.text(`Loan Amount: Rs. ${loan.approvedAmount}`, 14, 74);
    let sepLineY = 85;
    let extraOffset = 0;
    if (loan.loanReceivedDate) {
      doc.text(`Loan Received Date: ${new Date(loan.loanReceivedDate).toLocaleDateString('en-GB')}`, 14, 81);
      sepLineY = 89;
      extraOffset = 6;
    }
    
    doc.setLineWidth(0.5);
    doc.setDrawColor(188, 123, 31);
    doc.line(14, sepLineY, 196, sepLineY);

    const fineAmount = installment.fine || 0;
    const totalPaid = (installment.amount || 0) + fineAmount;

    doc.setFontSize(14);
    doc.setTextColor(103, 60, 28);
    let yPos = 100 + extraOffset;
    doc.text(`Installment Amount: Rs. ${installment.amount}`, 14, yPos);
    yPos += 10;
    if (fineAmount > 0) {
      doc.text(`Late Fine Paid: Rs. ${fineAmount}`, 14, yPos);
      yPos += 10;
    } else if (installment.overdueWaived) {
      doc.setFontSize(12);
      doc.text(`Late Fine: Rs. 0 (Overdue Cancelled / Waived)`, 14, yPos);
      doc.setFontSize(14);
      yPos += 10;
    }
    doc.setFont(undefined, 'bold');
    doc.text(`Total Paid: Rs. ${totalPaid}`, 14, yPos);
    doc.setFont(undefined, 'normal');
    yPos += 10;
    doc.text(`Payment Method: ${installment.paymentMethod || 'Cash'}`, 14, yPos);

    doc.line(14, yPos + 15, 196, yPos + 15);

    doc.setFontSize(12);
    doc.text(`Authorized Signatory: _________________________`, 110, yPos + 45);

    doc.save(`Receipt_${customerProfile?.customerId || 'loan'}_${installment._id.substring(0, 6)}.pdf`);
  };

  const fetchLoans = async () => {
    try {
      // Get loans (also runs customer-scoped overdue & CIBIL check)
      const { data } = await api.get('/api/loans/myloans');
      
      // Get fresh profile (with up-to-date CIBIL score) & sync Redux Navbar
      const profileRes = await api.get('/api/auth/profile');
      setCustomerProfile(profileRes.data);
      dispatch(setCredentials({ ...(userInfo || {}), ...profileRes.data, role: 'CUSTOMER' }));

      // For each loan, fetch details (installments)
      const loansWithDetails = await Promise.all(
        data.map(async (loan) => {
          const res = await api.get(`/api/loans/${loan._id}`);
          return res.data;
        })
      );
      setLoans(loansWithDetails);
      
      const requestsRes = await api.get('/api/loans/my-requests');
      setLoanRequests(requestsRes.data);
    } catch (err) {
      setError('Failed to fetch loans');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLoans();
  }, []);

  const handleLoanRequestSubmit = async (e) => {
    e.preventDefault();
    setRequestStatus('submitting');
    try {
      const duration = `${loanRequestData.durationValue} ${loanRequestData.loanType}`;
      await api.post('/api/loans/request', {
        requestedAmount: loanRequestData.requestedAmount,
        reason: loanRequestData.reason,
        requestedDuration: duration
      });
      setRequestStatus('success');
    } catch (err) {
      setRequestStatus(err.response?.data?.message || 'Failed to request loan');
    }
  };

  const handlePaymentContact = (installmentId) => {
    setShowPaymentContact(true);
  };

  const handleCancelRequest = async (requestId) => {
    if (window.confirm('Are you sure you want to request cancellation for this loan?')) {
      try {
        await api.post(`/api/loans/request/${requestId}/cancel-request`);
        alert('Cancellation requested successfully.');
        fetchLoans();
      } catch (err) {
        alert(err.response?.data?.message || 'Error requesting cancellation');
      }
    }
  };

  if (loading) return <div className="text-center p-8">Loading dashboard...</div>;

  return (
    <div>
      <div className="flex justify-between items-start mb-8">
        <div>
          <h1 className="text-3xl font-bold text-[#7b481c]">{t('my_dashboard')}</h1>
          {customerProfile && (
            <p className="text-[#bc7b1f] font-bold mt-1 tracking-wide">
              Customer ID: <span className="bg-[#f5eecc] px-2 py-0.5 rounded text-[#965a1a]">{customerProfile.customerId}</span>
            </p>
          )}
        </div>
        <button 
          onClick={() => setShowLoanModal(true)}
          className="bg-[#bc7b1f] text-white px-4 py-2 rounded hover:bg-[#965a1a] transition hover:-translate-y-1 shadow-md hover:shadow-lg"
        >
          {t('request_loan')}
        </button>
      </div>

      {error && <div className="bg-red-100 text-red-700 p-4 rounded mb-6">{error}</div>}

      <div className="flex border-b border-gray-200 mb-6">
        <button 
          className={`py-3 px-6 font-medium text-lg border-b-2 transition ${activeTab === 'active' ? 'border-[#bc7b1f] text-[#bc7b1f]' : 'border-transparent text-[#d79e27] hover:text-[#965a1a]'}`}
          onClick={() => setActiveTab('active')}
        >
          Active Loans
        </button>
        <button 
          className={`py-3 px-6 font-medium text-lg border-b-2 transition ${activeTab === 'pending' ? 'border-[#bc7b1f] text-[#bc7b1f]' : 'border-transparent text-[#d79e27] hover:text-[#965a1a]'}`}
          onClick={() => setActiveTab('pending')}
        >
          Pending / Approved / Rejected Requests
        </button>
      </div>

      {activeTab === 'pending' && (
        <div className="mb-8">
          {loanRequests.length === 0 ? (
            <div className="bg-[#fbf8eb] p-8 rounded-xl border border-[#bc7b1f] shadow text-center text-[#d79e27] text-lg">
              No loan requests found.
            </div>
          ) : (
            <div className="space-y-4">
              {loanRequests.map(req => {
                const timeDiff = new Date().getTime() - new Date(req.createdAt).getTime();
                const daysDiff = timeDiff / (1000 * 3600 * 24);
                const canCancel = req.status === 'PENDING' && daysDiff <= 2 && !req.cancellationRequested;

                return (
                  <div key={req._id} className="bg-[#fbf8eb] rounded-xl shadow-lg border border-[#e1b73e] p-6 border border-[#f5eecc] flex justify-between items-center transition hover:shadow-md">
                    <div>
                      <h3 className="font-bold text-xl text-[#673c1c] mb-1">Requested: ₹{req.requestedAmount}</h3>
                      <p className="text-[#bc7b1f] mb-1 font-medium">Duration: {req.requestedDuration} | Reason: {req.reason}</p>
                      <p className="text-sm text-gray-400">Requested on {new Date(req.createdAt).toLocaleDateString('en-GB')}</p>
                    </div>
                    <div className="text-right">
                      <span className={`inline-block px-4 py-2 rounded-full text-sm font-bold ${req.status === 'PENDING' ? 'bg-yellow-100 text-yellow-800' : req.status === 'REJECTED' ? 'bg-red-100 text-red-800' : 'bg-green-100 text-green-800'}`}>
                        {req.cancellationRequested ? 'Cancellation Requested' : req.status}
                      </span>
                      {canCancel && (
                        <div className="mt-3">
                          <button 
                            onClick={() => handleCancelRequest(req._id)}
                            className="text-sm bg-red-50 text-red-600 border border-red-200 px-4 py-2 rounded-lg hover:bg-red-100 transition font-medium"
                          >
                            Request Cancellation
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === 'active' && loans.length === 0 && (
        <div className="bg-[#fbf8eb] p-8 rounded-xl border border-[#bc7b1f] shadow text-center text-[#d79e27] text-lg">
          {t('no_loan_history')}
        </div>
      )}

      {activeTab === 'active' && loans.length > 0 && (
        <div className="space-y-8">
          {loans.map(({ loan, installments }) => {
            const paidInstallments = installments.filter(i => i.status === 'PAID');
            const totalPrincipalPaid = paidInstallments.reduce((sum, i) => sum + (i.amount || 0), 0);
            const totalFinesPaid = paidInstallments.reduce((sum, i) => sum + (i.fine || 0), 0);
            const totalPaid = totalPrincipalPaid + totalFinesPaid;
            return (
            <div key={loan._id} className="bg-[#fbf8eb] rounded-xl shadow-lg border border-[#e1b73e] overflow-hidden border border-gray-200">
              <div 
                className="p-6 bg-[#fbf8eb] hover:bg-[#f5eecc] cursor-pointer transition flex flex-wrap justify-between items-center gap-4"
                onClick={() => toggleLoan(loan._id)}
              >
                <div>
                  <h3 className="text-xl font-bold text-[#673c1c]">{t('loan')}: ₹{loan.approvedAmount}</h3>
                  {(() => {
                    const dueInfo = getNextDueInfo(installments);
                    return (
                      <div className="mt-1">
                        <p className="text-[#bc7b1f] font-medium">
                          {t('next_due')}: <span className="text-red-600 font-bold">{dueInfo.dateStr}</span>
                          {dueInfo.totalDue > 0 && (
                            <span className="ml-2 text-sm text-[#7b481c]">
                              (Payable: <strong className="text-emerald-800">₹{dueInfo.totalDue}</strong>
                              {dueInfo.hasFine && <span className="text-xs text-red-600 font-semibold ml-1">[₹{dueInfo.baseAmount} + ₹{dueInfo.fine} fine]</span>})
                            </span>
                          )}
                        </p>
                      </div>
                    );
                  })()}
                  <p className="text-sm font-bold text-green-700 mt-1">
                    Payments Made: {paidInstallments.length} / {loan.totalInstallments} | Total Paid So Far: ₹{totalPaid}
                    {totalFinesPaid > 0 && (
                      <span className="text-xs font-normal text-gray-600 ml-1">(₹{totalPrincipalPaid} + ₹{totalFinesPaid} fine)</span>
                    )}
                  </p>
                  {loan.loanReceivedDate && (
                    <p className="text-xs font-semibold text-emerald-900 bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 rounded-full inline-flex items-center gap-1.5 mt-2">
                      <span>💰 {t('loan_received_date')}:</span>
                      <span className="font-bold">{new Date(loan.loanReceivedDate).toLocaleDateString('en-GB')}</span>
                    </p>
                  )}
                </div>
                <div className="text-right flex items-center gap-4">
                  <div>
                    <span className={`px-3 py-1 rounded-full text-sm font-medium ${
                      loan.status === 'ACTIVE' ? 'bg-green-100 text-green-800' : 'bg-[#efdf9e] text-[#7b481c]'
                    }`}>
                      {loan.status}
                    </span>
                    <p className="text-sm text-[#d79e27] mt-2 font-medium">
                      {paidInstallments.length} / {loan.totalInstallments} Paid
                    </p>
                  </div>
                  <div className="text-[#fbf8eb]0">
                    {expandedLoans[loan._id] ? (
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" /></svg>
                    ) : (
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                    )}
                  </div>
                </div>
              </div>
              
              {expandedLoans[loan._id] && (
              <div className="p-6 border-t border-gray-200">
                {loan.loanReceivedDate && (
                  <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between text-sm">
                    <span className="font-medium text-emerald-900">{t('loan_received_date')}:</span>
                    <span className="font-bold text-emerald-800">{new Date(loan.loanReceivedDate).toLocaleDateString('en-GB')}</span>
                  </div>
                )}
                <h4 className="font-semibold text-[#965a1a] mb-4">{t('installment_schedule')}</h4>
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-200">
                    <thead className="bg-[#fbf8eb]">
                      <tr>
                        <th className="px-4 py-3 text-left text-xs font-medium text-[#d79e27] uppercase">{t('due_date')}</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-[#d79e27] uppercase">{t('amount')}</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-[#d79e27] uppercase">{t('fine')}</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-[#d79e27] uppercase">{t('status')}</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-[#d79e27] uppercase">{t('action')}</th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200">
                      {installments.map((inst, index) => {
                        const isUnlocked = inst.status !== 'PAID' && (index === 0 || installments[index-1].status === 'PAID');
                        return (
                        <tr key={inst._id}>
                          <td className="px-4 py-3 text-sm text-[#673c1c]">{new Date(inst.dueDate).toLocaleDateString('en-GB')}</td>
                          <td className="px-4 py-3 text-sm text-[#673c1c]">
                            <span className="font-semibold">₹{inst.amount}</span>
                            {inst.fine > 0 && inst.status !== 'PAID' && (
                              <div className="text-xs text-red-600 font-bold mt-0.5">
                                Total Due: ₹{inst.amount + inst.fine}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-sm text-red-600 font-bold">
                            {inst.fine > 0 ? (
                              <span className="bg-red-50 text-red-700 px-2 py-0.5 rounded border border-red-200">
                                ₹{inst.fine}
                              </span>
                            ) : '-'}
                          </td>
                          <td className="px-4 py-3 text-sm">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className={`px-2 py-1 rounded text-xs font-medium ${
                                inst.status === 'PAID' ? 'bg-green-100 text-green-800' :
                                inst.status === 'OVERDUE' ? 'bg-red-100 text-red-800 font-bold' :
                                'bg-yellow-100 text-yellow-800'
                              }`}>
                                {inst.status}
                              </span>
                              {inst.overdueWaived && (
                                <span className="px-2 py-0.5 rounded text-[11px] bg-blue-50 text-blue-700 border border-blue-200 font-medium">
                                  Overdue Waived
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-sm">
                            {isUnlocked && (
                              <button 
                                onClick={() => handlePaymentContact(inst._id)}
                                className="text-[#bc7b1f] hover:text-[#673c1c] font-medium"
                              >
                                {t('pay_contact_admin')}
                              </button>
                            )}
                            {inst.status !== 'PAID' && !isUnlocked && (
                              <span className="text-gray-400 italic text-xs">Locked</span>
                            )}
                            {inst.status === 'PAID' && (
                              <div className="flex flex-col items-start gap-1">
                                <span className="text-green-600 font-medium">{t('paid_on')} {new Date(inst.paymentDate).toLocaleDateString('en-GB')}</span>
                                <button 
                                  onClick={() => handleDownloadReceipt(inst, loan)}
                                  className="text-xs bg-[#f5eecc] text-[#965a1a] px-2 py-0.5 rounded border border-[#d79e27] hover:bg-[#ebdca0] transition font-medium"
                                >
                                  📄 Receipt PDF
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      )})}
                    </tbody>
                  </table>
                </div>
              </div>
              )}
            </div>
          );
          })}
        </div>
      )}

      {/* Loan Request Modal */}
      {showLoanModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <div className="bg-[#fbf8eb] rounded-xl shadow-lg border border-[#e1b73e]-xl max-w-md w-full p-6">
            <h3 className="text-xl font-bold mb-4">{t('request_new_loan')}</h3>
            
            {requestStatus === 'success' ? (
              <div className="text-center">
                <div className="bg-green-100 text-green-800 p-4 rounded mb-4">
                  Request received. You will receive confirmation through email and WhatsApp.
                </div>
                <button 
                  onClick={() => { setShowLoanModal(false); setRequestStatus(''); }}
                  className="bg-[#bc7b1f] text-white px-4 py-2 rounded hover:bg-[#965a1a]"
                >
                  Return to Dashboard
                </button>
              </div>
            ) : (
              <form onSubmit={handleLoanRequestSubmit}>
                {requestStatus && requestStatus !== 'submitting' && (
                  <div className="bg-red-100 text-red-700 p-3 rounded mb-4 text-sm">{requestStatus}</div>
                )}
                
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-[#965a1a]">{t('requested_amount')} (₹)</label>
                    <input 
                      type="number" 
                      required 
                      min="1000"
                      className="mt-1 w-full border border-[#d79e27] rounded-lg px-4 py-2 transition hover:border-[#bc7b1f]"
                      value={loanRequestData.requestedAmount}
                      onChange={e => setLoanRequestData({...loanRequestData, requestedAmount: e.target.value})}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#965a1a]">{t('reason_for_loan')}</label>
                    <textarea 
                      required 
                      className="mt-1 w-full border border-[#d79e27] rounded-lg px-4 py-2 transition hover:border-[#bc7b1f]"
                      value={loanRequestData.reason}
                      onChange={e => setLoanRequestData({...loanRequestData, reason: e.target.value})}
                    ></textarea>
                  </div>
                  
                  <div>
                    <label className="block text-sm font-medium text-[#965a1a] mb-2">{t('duration_type')}</label>
                    <div className="flex gap-4 mb-2">
                      <label className="flex items-center gap-2">
                        <input 
                          type="radio" 
                          name="loanType" 
                          value="months" 
                          checked={loanRequestData.loanType === 'months'}
                          onChange={() => setLoanRequestData({...loanRequestData, loanType: 'months', durationValue: '6'})}
                        /> 
                        {t('months')}
                      </label>
                      <label className="flex items-center gap-2">
                        <input 
                          type="radio" 
                          name="loanType" 
                          value="weeks" 
                          checked={loanRequestData.loanType === 'weeks'}
                          onChange={() => setLoanRequestData({...loanRequestData, loanType: 'weeks', durationValue: '24'})}
                        /> 
                        {t('weeks')}
                      </label>
                    </div>

                    <div className="grid grid-cols-2 gap-2 mt-2">
                      {loanRequestData.loanType === 'months' ? (
                        ['6', '12', '18', '24'].map(val => (
                          <label key={val} className="flex items-center gap-2">
                            <input 
                              type="radio" 
                              name="durationValue" 
                              value={val}
                              checked={loanRequestData.durationValue === val}
                              onChange={e => setLoanRequestData({...loanRequestData, durationValue: e.target.value})}
                            /> {val} {t('months')}
                          </label>
                        ))
                      ) : (
                        ['24', '48', '72', '96'].map(val => (
                          <label key={val} className="flex items-center gap-2">
                            <input 
                              type="radio" 
                              name="durationValue" 
                              value={val}
                              checked={loanRequestData.durationValue === val}
                              onChange={e => setLoanRequestData({...loanRequestData, durationValue: e.target.value})}
                            /> {val} {t('weeks')}
                          </label>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                <div className="mt-6 flex justify-end gap-3">
                  <button 
                    type="button" 
                    onClick={() => setShowLoanModal(false)}
                    className="px-4 py-2 text-[#bc7b1f] hover:text-[#673c1c]"
                  >
                    {t('cancel')}
                  </button>
                  <button 
                    type="submit" 
                    disabled={requestStatus === 'submitting'}
                    className="bg-[#bc7b1f] text-white px-4 py-2 rounded hover:bg-[#965a1a] disabled:bg-blue-400"
                  >
                    {t('submit_request')}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Payment Contact Modal */}
      {showPaymentContact && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-[#fbf8eb] rounded-xl shadow-lg border border-[#e1b73e] max-w-sm w-full p-6 text-center">
            <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-yellow-100 mb-4">
              <svg className="h-6 w-6 text-yellow-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
              </svg>
            </div>
            <h3 className="text-lg leading-6 font-bold text-[#673c1c] mb-2">Payment Contact</h3>
            <div className="mt-2">
              <p className="text-sm text-[#965a1a]">
                Please call <strong className="text-[#bc7b1f]">7029368862</strong> / <strong className="text-[#bc7b1f]">9046377730</strong> for the transaction.
              </p>
            </div>
            <div className="mt-6">
              <button
                type="button"
                className="w-full inline-flex justify-center rounded-md border border-transparent shadow-sm px-4 py-2 bg-[#bc7b1f] text-base font-medium text-white hover:bg-[#965a1a] focus:outline-none sm:text-sm"
                onClick={() => setShowPaymentContact(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CustomerDashboard;
