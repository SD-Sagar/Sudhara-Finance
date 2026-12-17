import React, { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import api from '../../utils/axiosConfig';
import { useLanguage } from '../../contexts/LanguageContext';
import { generateCustomerFormPDF } from '../../utils/customerFormPdf';
import DocumentScannerModal from '../../components/DocumentScannerModal';
import FormScanModal from '../../components/FormScanModal';
import UpiSettingsModal from '../../components/UpiSettingsModal';
import {
  buildUpiPayUri,
  buildQrServerUrl,
  DEFAULT_PAYEE_NAME,
  getEffectiveQrAmount,
  isValidUpiId,
} from '../../utils/upi';
import { Camera, ScanLine, Settings, QrCode, Download, Image as ImageIcon, Share2, RotateCcw, AlertCircle, Check } from 'lucide-react';

const AdminDashboard = () => {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState('registrations'); // registrations, loans, customers, add-customer

  // Data states
  const [registrations, setRegistrations] = useState([]);
  const [loanRequests, setLoanRequests] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const pendingNotifTargetRef = useRef(null);
  const [highlightedNotifTarget, setHighlightedNotifTarget] = useState(null);
  const [adminScannerField, setAdminScannerField] = useState(null);
  const [showFormScanModal, setShowFormScanModal] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Modals / Selected Items
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [copiedPhoneField, setCopiedPhoneField] = useState('');

  const copyPhoneText = async (text, fieldKey) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPhoneField(fieldKey);
      setTimeout(() => setCopiedPhoneField(''), 2000);
    } catch {
      alert('Failed to copy to clipboard.');
    }
  };

  const formatWhatsAppPhone = (rawPhone) => {
    const digits = String(rawPhone || '').replace(/\D/g, '');
    if (!digits) return '';
    if (digits.length === 10) return `91${digits}`;
    if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
    return digits;
  };
  const [expandedLoans, setExpandedLoans] = useState({});
  const toggleLoan = (loanId) => setExpandedLoans(prev => ({ ...prev, [loanId]: !prev[loanId] }));
  const [selectedLoanRequest, setSelectedLoanRequest] = useState(null);
  const [selectedInstallments, setSelectedInstallments] = useState([]);
  const [customerPage, setCustomerPage] = useState(1);
  const [customerTotalPages, setCustomerTotalPages] = useState(1);
  const [customerTotalCount, setCustomerTotalCount] = useState(0);

  // UPI Settings & Per-Installment QR State
  const [upiSettings, setUpiSettings] = useState({ upiId: '', payeeName: DEFAULT_PAYEE_NAME });
  const [showUpiSettingsModal, setShowUpiSettingsModal] = useState(false);
  const [editingQrInstId, setEditingQrInstId] = useState(null);
  const [qrAmountInput, setQrAmountInput] = useState('');
  const [savingQrAmount, setSavingQrAmount] = useState(false);
  const [qrCopied, setQrCopied] = useState(false);
  const [canShareQrFile, setCanShareQrFile] = useState(false);

  useEffect(() => {
    if (typeof navigator !== 'undefined' && navigator.canShare) {
      try {
        const dummy = new File(['test'], 'qr.png', { type: 'image/png' });
        setCanShareQrFile(navigator.canShare({ files: [dummy] }));
      } catch {
        setCanShareQrFile(false);
      }
    }
  }, []);

  // WhatsApp / SMS Message Template Modal State
  const [whatsappModal, setWhatsappModal] = useState({
    isOpen: false,
    mode: 'general', // 'general' | 'pre_payment'
    customerId: '',
    customerName: '',
    phone: '',
    actionTitle: '',
    actionDetails: '',
    dateTime: '',
    messageText: '',
    copied: false,
    qrAmount: 0,
    defaultDueAmount: 0,
    isCustomQrAmount: false,
    upiUri: '',
    qrDataUrl: '',
    includeQrLink: true,
    prePaymentContext: null,
  });

  const generateWhatsAppMessage = ({ customerId, customerName, actionTitle, actionDetails, dateTime }) => {
    return `*Shudhara Women Development Organization*\n` +
      `--------------------------------\n` +
      `👤 *Customer Name:* ${customerName || 'N/A'}\n` +
      `🆔 *Customer ID:* ${customerId || 'N/A'}\n` +
      `📌 *Action:* ${actionTitle}\n` +
      `${actionDetails ? `ℹ️ *Details:* ${actionDetails}\n` : ''}` +
      `📅 *Date & Time:* ${dateTime}\n` +
      `🌐 *Website:* https://swdo.in\n` +
      `--------------------------------\n` +
      `Thank you for banking with us!`;
  };

  const buildPrePaymentReminderText = ({
    customerName,
    customerId,
    dueDateStr,
    installmentAmount,
    fineAmount,
    defaultDue,
    qrAmount,
    isCustomQr,
    upiCfg,
    upiUri,
    includeQrLink,
  }) => {
    const hasValidUpi = isValidUpiId(upiCfg?.upiId);
    const senderName = upiCfg?.payeeName || DEFAULT_PAYEE_NAME;
    const fineLine = fineAmount > 0 ? `\n⚠️ *Late Fine:* ₹${fineAmount}` : '';
    const customQrLine = isCustomQr
      ? `\n💳 *QR Payment Amount:* ${qrAmount === 0 ? 'Open Amount (Enter Any Amount)' : `₹${qrAmount}`}`
      : '';

    let upiSection = '';
    if (hasValidUpi && upiUri) {
      const qrImgUrl = buildQrServerUrl(upiUri);
      const amountText = qrAmount > 0 ? `Exact ₹${qrAmount}` : 'via UPI (Enter Amount)';
      const payLine = `Pay instantly via UPI (Tap below to pay ${amountText}):\n👉 ${upiUri}`;
      const qrLine = includeQrLink
        ? `📸 Scan & Pay QR Code (${qrAmount > 0 ? `Exact ₹${qrAmount}` : 'Open Amount'}):\n👉 ${qrImgUrl}`
        : `(Scan the attached QR code image)`;
      upiSection = `\n\n${payLine}\n\n— or —\n\n${qrLine}\n\nUPI ID: ${upiCfg.upiId}`;
    }

    return `*${senderName}*\n` +
      `--------------------------------\n` +
      `Hi ${customerName || 'Customer'},\n\n` +
      `Friendly reminder regarding your upcoming/due loan installment:\n` +
      `🆔 *Customer ID:* ${customerId || 'N/A'}\n` +
      `📅 *Due Date:* ${dueDateStr}\n` +
      `💰 *Installment Amount:* ₹${installmentAmount}` +
      fineLine +
      `\n💵 *Total Installment Due:* ₹${defaultDue}` +
      customQrLine +
      upiSection +
      `\n\n🌐 *Portal:* https://swdo.in\n` +
      `--------------------------------\n` +
      `Thank you!`;
  };

  const openWhatsAppDialog = ({ customerId, customerName, phone, actionTitle, actionDetails, dateObj }) => {
    let dateFormatted = '';
    let timeFormatted = '';

    if (dateObj) {
      const d = new Date(dateObj);
      dateFormatted = d.toLocaleDateString('en-GB');
      if (d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0) {
        timeFormatted = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
      } else {
        timeFormatted = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
      }
    } else {
      const now = new Date();
      dateFormatted = now.toLocaleDateString('en-GB');
      timeFormatted = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
    }

    const dateTime = `${dateFormatted} at ${timeFormatted}`;

    const messageText = generateWhatsAppMessage({
      customerId,
      customerName,
      actionTitle,
      actionDetails,
      dateTime
    });

    setQrCopied(false);
    setWhatsappModal({
      isOpen: true,
      mode: 'general',
      customerId,
      customerName,
      phone: phone || '',
      actionTitle,
      actionDetails,
      dateTime,
      messageText,
      copied: false,
      qrAmount: 0,
      defaultDueAmount: 0,
      isCustomQrAmount: false,
      upiUri: '',
      qrDataUrl: '',
      includeQrLink: true,
      prePaymentContext: null,
    });
  };

  const openPrePaymentWhatsAppDialog = async ({ customer, installment }) => {
    const dueDateStr = new Date(installment.dueDate).toLocaleDateString('en-GB');
    const installmentAmount = Number(installment.amount || 0);
    const fineAmount = Number(installment.fine || 0);
    const defaultDue = installmentAmount + fineAmount;
    const qrAmount = getEffectiveQrAmount(installment);
    const isCustomQr = installment.customQrAmount !== null && installment.customQrAmount !== undefined;
    const hasValidUpi = isValidUpiId(upiSettings.upiId);

    const upiUri = hasValidUpi
      ? buildUpiPayUri({
          upiId: upiSettings.upiId,
          payeeName: upiSettings.payeeName || DEFAULT_PAYEE_NAME,
          amount: qrAmount > 0 ? qrAmount : null,
          noteTitle: `EMI ${customer.customerId} ${dueDateStr}`,
        })
      : '';

    const prePaymentContext = {
      customerName: customer.name,
      customerId: customer.customerId,
      dueDateStr,
      installmentAmount,
      fineAmount,
      defaultDue,
      qrAmount,
      isCustomQr,
      upiCfg: upiSettings,
      upiUri,
    };

    const messageText = buildPrePaymentReminderText({
      ...prePaymentContext,
      includeQrLink: true,
    });

    let qrDataUrl = '';
    if (hasValidUpi && upiUri) {
      try {
        qrDataUrl = await QRCode.toDataURL(upiUri, {
          width: 320,
          margin: 2,
          color: { dark: '#000000', light: '#ffffff' },
          errorCorrectionLevel: 'M',
        });
      } catch {
        qrDataUrl = '';
      }
    }

    setQrCopied(false);
    setWhatsappModal({
      isOpen: true,
      mode: 'pre_payment',
      customerId: customer.customerId,
      customerName: customer.name,
      phone: customer.whatsappNumber || '',
      actionTitle: 'Installment Payment Reminder',
      actionDetails: '',
      dateTime: dueDateStr,
      messageText,
      copied: false,
      qrAmount,
      defaultDueAmount: defaultDue,
      isCustomQrAmount: isCustomQr,
      upiUri,
      qrDataUrl,
      includeQrLink: true,
      prePaymentContext,
    });
  };

  // Edit Customer State
  const [isEditingCustomer, setIsEditingCustomer] = useState(false);
  const [editCustomerData, setEditCustomerData] = useState({});
  const [editCustomerFiles, setEditCustomerFiles] = useState({ photo: null, aadhaarDoc: null, voterIdDoc: null, panDoc: null });

  // Customer Search
  const [searchQuery, setSearchQuery] = useState('');

  // Add Customer State
  const [addCustomerData, setAddCustomerData] = useState({
    name: '', whatsappNumber: '', mobileNumber: '', email: '',
    aadhaar: '', voterId: '', pan: '', maritalStatus: 'Unmarried', permanentAddress: '', password: ''
  });
  const [addCustomerFiles, setAddCustomerFiles] = useState({
    photo: null,
    aadhaarDoc: null,
    voterIdDoc: null,
    panDoc: null
  });

  // Helper to format ISO date (YYYY-MM-DD) to Indian Standard (DD-MM-YYYY)
  const formatDateDDMMYYYY = (isoDateStr) => {
    if (!isoDateStr) return '';
    const parts = isoDateStr.split('-');
    if (parts.length === 3) {
      return `${parts[2]}-${parts[1]}-${parts[0]}`;
    }
    return isoDateStr;
  };

  // Helper to calculate completion date based on start date and duration (weeks/months)
  const calculateCompletionDate = (startDateStr, durationStr) => {
    if (!startDateStr || !durationStr) return '';
    const match = durationStr.toLowerCase().match(/(\d+)\s*(week|month)/);
    if (!match) return '';
    const value = parseInt(match[1]);
    const unit = match[2];

    const parts = startDateStr.split('-');
    if (parts.length !== 3) return '';
    const year = parseInt(parts[0]);
    const month = parseInt(parts[1]);
    const day = parseInt(parts[2]);

    const date = new Date(year, month - 1, day);
    if (unit.startsWith('week')) {
      date.setDate(date.getDate() + (value * 7));
    } else if (unit.startsWith('month')) {
      date.setMonth(date.getMonth() + value);
    }

    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  // Loan Config State
  const [loanConfig, setLoanConfig] = useState({
    approvedAmount: '',
    duration: '',
    installmentAmount: '',
    installmentFrequency: 'Monthly', // 'Monthly' or 'Weekly'
    startDate: new Date().toISOString().split('T')[0],
    completionDate: '',
    loanReceivedDate: ''
  });

  // State for editing Loan Received Date in Loan History
  const [editingLoanReceivedDateId, setEditingLoanReceivedDateId] = useState(null);
  const [loanReceivedDateInput, setLoanReceivedDateInput] = useState('');
  const [savingLoanReceivedDate, setSavingLoanReceivedDate] = useState(false);

  const handleStartEditReceivedDate = (loan, e) => {
    if (e) e.stopPropagation();
    setEditingLoanReceivedDateId(loan._id);
    if (loan.loanReceivedDate) {
      const d = new Date(loan.loanReceivedDate);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      setLoanReceivedDateInput(`${y}-${m}-${day}`);
    } else {
      const today = new Date();
      const y = today.getFullYear();
      const m = String(today.getMonth() + 1).padStart(2, '0');
      const day = String(today.getDate()).padStart(2, '0');
      setLoanReceivedDateInput(`${y}-${m}-${day}`);
    }
  };

  const handleSaveLoanReceivedDate = async (loanId, e) => {
    if (e) e.stopPropagation();
    try {
      setSavingLoanReceivedDate(true);
      const payload = { loanReceivedDate: loanReceivedDateInput || null };
      const { data } = await api.put(`/api/loans/${loanId}/received-date`, payload);

      setSelectedCustomer(prev => {
        if (!prev || !prev.loansData) return prev;
        return {
          ...prev,
          loansData: prev.loansData.map(ld => {
            if (ld.loan._id === loanId) {
              return {
                ...ld,
                loan: {
                  ...ld.loan,
                  loanReceivedDate: data.loan.loanReceivedDate
                }
              };
            }
            return ld;
          })
        };
      });
      setEditingLoanReceivedDateId(null);
    } catch (err) {
      alert(err.response?.data?.message || 'Error updating loan received date');
    } finally {
      setSavingLoanReceivedDate(false);
    }
  };

  const handleDurationChange = (val) => {
    const compDate = calculateCompletionDate(loanConfig.startDate, val);
    setLoanConfig(prev => ({
      ...prev,
      duration: val,
      completionDate: compDate || prev.completionDate
    }));
  };

  const handleDatesChange = (field, val) => {
    setLoanConfig(prev => {
      let newConfig = { ...prev, [field]: val };

      if (field === 'startDate') {
        newConfig.completionDate = calculateCompletionDate(val, newConfig.duration) || newConfig.completionDate;
      } else if (field === 'installmentFrequency') {
        if (val === 'Weekly' && newConfig.duration.toLowerCase().includes('month')) {
          const months = parseInt(newConfig.duration) || 6;
          newConfig.duration = `${months * 4} weeks`;
          newConfig.completionDate = calculateCompletionDate(newConfig.startDate, newConfig.duration);
        } else if (val === 'Monthly' && newConfig.duration.toLowerCase().includes('week')) {
          const weeks = parseInt(newConfig.duration) || 24;
          newConfig.duration = `${Math.ceil(weeks / 4)} months`;
          newConfig.completionDate = calculateCompletionDate(newConfig.startDate, newConfig.duration);
        }
      } else if (field === 'completionDate') {
        if (newConfig.startDate && val) {
          const [sy, sm, sd] = newConfig.startDate.split('-').map(Number);
          const [ey, em, ed] = val.split('-').map(Number);
          const start = new Date(sy, sm - 1, sd);
          const end = new Date(ey, em - 1, ed);
          if (end > start) {
            const timeDiff = end.getTime() - start.getTime();
            const daysDiff = timeDiff / (1000 * 3600 * 24);
            if (newConfig.installmentFrequency === 'Monthly') {
              newConfig.duration = `${Math.ceil(daysDiff / 30)} months`;
            } else if (newConfig.installmentFrequency === 'Weekly') {
              newConfig.duration = `${Math.ceil(daysDiff / 7)} weeks`;
            }
          }
        }
      }
      return newConfig;
    });
  };

  const fetchCustomersPage = async (page = 1, search = '') => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/api/customers', {
        params: { page, limit: 12, search }
      });
      setCustomers(data.customers || []);
      setCustomerPage(data.page || 1);
      setCustomerTotalPages(data.totalPages || 1);
      setCustomerTotalCount(data.totalCustomers || 0);
    } catch (err) {
      setError('Failed to fetch customers');
    } finally {
      setLoading(false);
    }
  };

  const fetchData = async () => {
    if (activeTab === 'customers') {
      await fetchCustomersPage(customerPage, searchQuery);
      return;
    }
    setLoading(true);
    setError('');
    try {
      if (activeTab === 'registrations') {
        const { data } = await api.get('/api/registration/pending');
        setRegistrations(data);
      } else if (activeTab === 'loans') {
        const { data } = await api.get('/api/loans/requests');
        setLoanRequests(data);
      }
    } catch (err) {
      setError('Failed to fetch data');
    } finally {
      setLoading(false);
    }
  };

  const fetchNotifications = async () => {
    try {
      const { data } = await api.get('/api/notifications/admin');
      const items = Array.isArray(data) ? data : [];
      const cleared = JSON.parse(localStorage.getItem('cleared_notifs') || '{}');
      const liveIds = new Set(items.map((item) => item.id));
      let pruned = false;
      Object.keys(cleared).forEach((key) => {
        if (!liveIds.has(key)) {
          delete cleared[key];
          pruned = true;
        }
      });
      if (pruned) {
        localStorage.setItem('cleared_notifs', JSON.stringify(cleared));
      }
      const activeNotifs = items.filter((n) => !cleared[n.id]);
      setNotifications(activeNotifs);
    } catch (err) {
      console.error('Failed to fetch notifications', err);
    }
  };

  const handleClearAllNotifications = () => {
    const cleared = JSON.parse(localStorage.getItem('cleared_notifs') || '{}');
    notifications.forEach((n) => {
      cleared[n.id] = true;
    });
    localStorage.setItem('cleared_notifs', JSON.stringify(cleared));
    setNotifications([]);
  };

  const handleNotificationClick = (notif) => {
    setShowNotifications(false);
    const cleared = JSON.parse(localStorage.getItem('cleared_notifs') || '{}');
    cleared[notif.id] = true;
    localStorage.setItem('cleared_notifs', JSON.stringify(cleared));
    setNotifications((prev) => prev.filter((n) => n.id !== notif.id));

    setHighlightedNotifTarget({
      regId: notif.targetRegistrationId || null,
      requestId: notif.targetRequestId || null,
      loanId: notif.targetLoanId || null,
      installmentId: notif.targetInstallmentId || null,
    });

    if (notif.actionTab === 'customers' && notif.targetCustomerId) {
      if (activeTab === 'customers') {
        if (notif.targetLoanId) {
          setExpandedLoans((prev) => ({ ...prev, [notif.targetLoanId]: true }));
        }
        viewCustomerProfile(notif.targetCustomerId);
      } else {
        pendingNotifTargetRef.current = {
          customerId: notif.targetCustomerId,
          loanId: notif.targetLoanId,
          installmentId: notif.targetInstallmentId,
        };
        setActiveTab('customers');
      }
      return;
    }

    if (activeTab === notif.actionTab) {
      fetchData();
    } else {
      setActiveTab(notif.actionTab);
    }
  };

  const fetchUpiSettings = async () => {
    try {
      const { data } = await api.get('/api/settings/upi');
      if (data) setUpiSettings(data);
    } catch {
      // ignore on background fetch
    }
  };

  useEffect(() => {
    fetchData();
    fetchNotifications();
    fetchUpiSettings();
    const pendingTarget = pendingNotifTargetRef.current;
    if (activeTab === 'customers' && pendingTarget?.customerId) {
      pendingNotifTargetRef.current = null;
      if (pendingTarget.loanId) {
        setExpandedLoans((prev) => ({ ...prev, [pendingTarget.loanId]: true }));
      }
      viewCustomerProfile(pendingTarget.customerId);
    } else {
      setSelectedCustomer(null);
    }
  }, [activeTab]);

  useEffect(() => {
    const onFocus = () => fetchNotifications();
    window.addEventListener('focus', onFocus);
    const interval = setInterval(fetchNotifications, 45000);
    return () => {
      window.removeEventListener('focus', onFocus);
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    if (!highlightedNotifTarget) return;
    let elementId = null;
    if (activeTab === 'registrations' && highlightedNotifTarget.regId) {
      elementId = `reg-card-${highlightedNotifTarget.regId}`;
    } else if (activeTab === 'loans' && highlightedNotifTarget.requestId) {
      elementId = `loan-req-card-${highlightedNotifTarget.requestId}`;
    } else if (activeTab === 'customers' && selectedCustomer && !selectedCustomer._loadingDetails && highlightedNotifTarget.installmentId) {
      elementId = `inst-row-${highlightedNotifTarget.installmentId}`;
    }
    if (!elementId) return;

    const scrollTimer = setTimeout(() => {
      const el = document.getElementById(elementId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 120);
    const clearTimer = setTimeout(() => {
      setHighlightedNotifTarget(null);
    }, 6000);

    return () => {
      clearTimeout(scrollTimer);
      clearTimeout(clearTimer);
    };
  }, [highlightedNotifTarget, activeTab, registrations, loanRequests, selectedCustomer]);

  useEffect(() => {
    if (activeTab !== 'customers') return;
    const timer = setTimeout(() => {
      fetchCustomersPage(1, searchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Removed auto-calculate useEffects to prevent infinite loops
  // Actions - Registrations
  const handleApproveRegistration = async (id) => {
    const password = prompt('Create a password for this customer (min 6 chars):');
    if (!password) {
      alert('Approval cancelled. Password is required.');
      return;
    }
    if (password.length < 6) {
      alert('Password must be at least 6 characters.');
      return;
    }

    try {
      await api.put(`/api/registration/${id}/approve`, { password });
      fetchData();
      fetchNotifications();
      alert('Registration approved and credentials sent to customer.');
    } catch (err) {
      alert(err.response?.data?.message || 'Error approving');
    }
  };

  const handleRejectRegistration = async (id) => {
    try {
      await api.put(`/api/registration/${id}/reject`);
      fetchData();
      fetchNotifications();
    } catch (err) {
      alert('Error rejecting');
    }
  };

  // Actions - Loans
  const handleApproveLoan = async (e) => {
    e.preventDefault();
    try {
      const { data } = await api.post(`/api/loans/approve/${selectedLoanRequest._id}`, loanConfig);
      const approvedReq = selectedLoanRequest;
      setSelectedLoanRequest(null);
      fetchData();
      fetchNotifications();

      openWhatsAppDialog({
        customerId: approvedReq.customer?.customerId,
        customerName: approvedReq.customer?.name,
        phone: approvedReq.customer?.whatsappNumber || '',
        actionTitle: 'Loan Request Approved',
        actionDetails: `Loan of ₹${loanConfig.approvedAmount} has been approved. Duration: ${loanConfig.duration}, Installment: ₹${loanConfig.installmentAmount || 'Scheduled'}.`,
        dateObj: new Date()
      });
    } catch (err) {
      alert(err.response?.data?.message || 'Error approving loan');
    }
  };

  const handleRejectLoan = async (requestId) => {
    const reqToReject = loanRequests.find(r => r._id === requestId);
    if (!window.confirm(`Are you sure you want to reject this loan request for ${reqToReject?.customer?.name || 'this customer'}?`)) {
      return;
    }

    try {
      const { data } = await api.post(`/api/loans/request/${requestId}/reject`);
      fetchData();
      fetchNotifications();

      openWhatsAppDialog({
        customerId: reqToReject?.customer?.customerId,
        customerName: reqToReject?.customer?.name,
        phone: reqToReject?.customer?.whatsappNumber || '',
        actionTitle: 'Loan Request Rejected',
        actionDetails: `Loan request of ₹${reqToReject?.requestedAmount} for ${reqToReject?.requestedDuration} has been rejected. Customer is eligible to re-apply from dashboard.`,
        dateObj: new Date()
      });
    } catch (err) {
      alert(err.response?.data?.message || 'Error rejecting loan request');
    }
  };

  const handleResolveCancellation = async (requestId, action) => {
    if (window.confirm(`Are you sure you want to ${action} this cancellation request?`)) {
      try {
        await api.post(`/api/loans/request/${requestId}/cancel-resolve`, { action });
        fetchData();
        fetchNotifications();
      } catch (err) {
        alert(err.response?.data?.message || 'Error resolving cancellation');
      }
    }
  };

  // Actions - Customers & Payments
  const viewCustomerProfile = async (id, previewCustomer = null) => {
    setProfileLoading(true);
    if (previewCustomer) {
      setSelectedCustomer({ ...previewCustomer, loansData: [], _loadingDetails: true });
    }
    try {
      const { data } = await api.get(`/api/customers/${id}`);
      const loansWithInstallments = data.loansData
        ? data.loansData
        : await Promise.all(
            (data.loans || []).map(async (loan) => {
              const res = await api.get(`/api/loans/${loan._id}`);
              return res.data;
            })
          );

      if (data.upiSettings) {
        setUpiSettings(data.upiSettings);
      }
      setSelectedCustomer({ ...data.customer, loansData: loansWithInstallments, _loadingDetails: false });
    } catch (err) {
      alert('Failed to load customer profile');
      if (previewCustomer) setSelectedCustomer(null);
    } finally {
      setProfileLoading(false);
    }
  };

    const handleMarkPaid = async (installmentId, defaultPaymentMethod = 'Cash') => {
      const today = new Date();
      const defaultDate = `${String(today.getDate()).padStart(2, '0')}-${String(today.getMonth() + 1).padStart(2, '0')}-${today.getFullYear()}`;

      let paymentDateStr = prompt('Enter payment date (DD-MM-YYYY). Leave empty for today:', defaultDate);
      if (paymentDateStr === null) return;

      let paymentDate;
      if (paymentDateStr.trim() !== '') {
        const parts = paymentDateStr.trim().split('-');
        if (parts.length === 3) {
          paymentDate = `${parts[2]}-${parts[1]}-${parts[0]}`; // Convert to YYYY-MM-DD for backend
        } else {
          alert('Invalid date format. Please use DD-MM-YYYY');
          return;
        }
      }

      const paymentMethod = prompt('Enter payment method (Cash or Online):', defaultPaymentMethod);
      if (!paymentMethod || !['Cash', 'Online'].includes(paymentMethod)) {
        alert('Invalid payment method. Cancelled.');
        return;
      }

      try {
        const { data } = await api.put(`/api/installments/${installmentId}/pay`, { paymentMethod, paymentDate });
        // refresh profile & notifications
        viewCustomerProfile(selectedCustomer._id);
        fetchNotifications();

        const paidInst = data.installment;
        const actualPaymentDate = paidInst?.paymentDate ? new Date(paidInst.paymentDate) : new Date();
        const fineText = paidInst?.fine > 0 ? ` (Amount: ₹${paidInst.amount} + Late Fine: ₹${paidInst.fine} = Total Paid: ₹${paidInst.amount + paidInst.fine})` : `Amount: ₹${paidInst?.amount || ''}`;
        openWhatsAppDialog({
          customerId: selectedCustomer.customerId,
          customerName: selectedCustomer.name,
          phone: selectedCustomer.whatsappNumber || '',
          actionTitle: 'Installment Payment Received',
          actionDetails: `Installment marked as PAID via ${paymentMethod}. ${fineText}.`,
          dateObj: actualPaymentDate
        });
      } catch (err) {
        alert(err.response?.data?.message || 'Error marking as paid');
      }
    };

    const handleBulkMarkPaid = async () => {
      if (selectedInstallments.length === 0) return;

      const today = new Date();
      const defaultDate = `${String(today.getDate()).padStart(2, '0')}-${String(today.getMonth() + 1).padStart(2, '0')}-${today.getFullYear()}`;

      let paymentDateStr = prompt(`Marking ${selectedInstallments.length} installments paid.\nEnter payment date (DD-MM-YYYY):`, defaultDate);
      if (paymentDateStr === null) return;

      let paymentDate;
      if (paymentDateStr.trim() !== '') {
        const parts = paymentDateStr.trim().split('-');
        if (parts.length === 3) {
          paymentDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
        } else {
          alert('Invalid date format. Please use DD-MM-YYYY');
          return;
        }
      }

      const paymentMethod = prompt('Enter payment method (Cash or Online) for all selected:', 'Cash');
      if (!paymentMethod || !['Cash', 'Online'].includes(paymentMethod)) {
        alert('Invalid payment method. Cancelled.');
        return;
      }

      const count = selectedInstallments.length;
      try {
        const { data } = await api.put(`/api/installments/bulk-pay`, {
          installmentIds: selectedInstallments,
          paymentMethod,
          paymentDate
        });
        setSelectedInstallments([]);
        viewCustomerProfile(selectedCustomer._id);
        fetchNotifications();

        const actualPaymentDate = paymentDate ? new Date(paymentDate) : new Date();
        const fineNote = (data.totalFine || 0) > 0 ? ` (Principal: ₹${data.totalAmount} + Late Fine: ₹${data.totalFine} = Total Paid: ₹${data.totalPaid})` : (data.totalPaid ? ` (Total Paid: ₹${data.totalPaid})` : '');
        openWhatsAppDialog({
          customerId: selectedCustomer.customerId,
          customerName: selectedCustomer.name,
          phone: selectedCustomer.whatsappNumber || '',
          actionTitle: 'Bulk Installments Payment Received',
          actionDetails: `${data.paidCount || count} installments marked as PAID via ${paymentMethod}${fineNote}.`,
          dateObj: actualPaymentDate
        });
      } catch (err) {
        alert(err.response?.data?.message || 'Error marking bulk as paid');
      }
    };

    const handleCancelOverdue = async (inst) => {
      const hasFine = (inst.fine || 0) > 0;
      const msg = hasFine
        ? `Cancel overdue for installment due ${new Date(inst.dueDate).toLocaleDateString('en-GB')}? This will reset status to PENDING, waive the ₹${inst.fine} fine, and restore any deducted CIBIL points.`
        : `Cancel overdue status for installment due ${new Date(inst.dueDate).toLocaleDateString('en-GB')}?`;
      if (!window.confirm(msg)) return;

      try {
        const { data } = await api.put(`/api/installments/${inst._id}/cancel-overdue`);
        await viewCustomerProfile(selectedCustomer._id);
        fetchNotifications();
        alert(data.message || 'Overdue cancelled successfully.');
      } catch (err) {
        alert(err.response?.data?.message || 'Error cancelling overdue');
      }
    };

    const handleSaveQrAmount = async (instId, reset = false) => {
      if (!reset) {
        if (qrAmountInput === '' || Number(qrAmountInput) < 0 || Number.isNaN(Number(qrAmountInput))) {
          alert('Please enter 0 (for Open Amount QR) or a valid positive amount.');
          return;
        }
      }
      setSavingQrAmount(true);
      try {
        const payload = reset ? { reset: true } : { customQrAmount: Number(qrAmountInput) };
        await api.put(`/api/installments/${instId}/qr-amount`, payload);
        setEditingQrInstId(null);
        setQrAmountInput('');
        await viewCustomerProfile(selectedCustomer._id);
      } catch (err) {
        alert(err.response?.data?.message || 'Failed to update QR amount');
      } finally {
        setSavingQrAmount(false);
      }
    };

    const handleToggleCustomerStatus = async (id, currentStatus) => {
      const action = currentStatus === 'ACTIVE' ? 'deactivate' : 'activate';
      if (window.confirm(`Are you sure you want to ${action} this customer?`)) {
        try {
          if (action === 'deactivate') {
            await api.delete(`/api/customers/${id}`);
          } else {
            await api.put(`/api/customers/${id}/activate`); // We need to add this endpoint
          }
          setSelectedCustomer(null);
          fetchData();
        } catch (err) {
          alert(`Error ${action}ing customer`);
        }
      }
    };

    const handleEditCustomerFileChange = (e) => {
      const file = e.target.files[0];
      if (file && file.size > 150 * 1024) {
        alert(`${e.target.name} must be less than 150KB`);
        e.target.value = null; // reset
        return;
      }
      setEditCustomerFiles({ ...editCustomerFiles, [e.target.name]: file });
    };

    const handleEditCustomerSubmit = async (e) => {
      e.preventDefault();
      setLoading(true);
      const formData = new FormData();
      Object.keys(editCustomerData).forEach(key => formData.append(key, editCustomerData[key]));
      if (editCustomerFiles.photo) formData.append('photo', editCustomerFiles.photo);
      if (editCustomerFiles.aadhaarDoc) formData.append('aadhaarDoc', editCustomerFiles.aadhaarDoc);
      if (editCustomerFiles.voterIdDoc) formData.append('voterIdDoc', editCustomerFiles.voterIdDoc);
      if (editCustomerFiles.panDoc) formData.append('panDoc', editCustomerFiles.panDoc);

      try {
        await api.put(`/api/customers/${selectedCustomer._id}`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' }
        });
        alert('Customer updated successfully.');
        setIsEditingCustomer(false);
        viewCustomerProfile(selectedCustomer._id);
      } catch (err) {
        alert(err.response?.data?.message || 'Error updating customer');
      } finally {
        setLoading(false);
      }
    };

    const handleResetPassword = async (customerId) => {
      const newPassword = prompt('Enter a new password for this customer (min 6 chars):');
      if (!newPassword) return;
      if (newPassword.length < 6) {
        alert('Password must be at least 6 characters.');
        return;
      }

      try {
        await api.put(`/api/customers/${customerId}/reset-password`, { newPassword });
        alert('Password reset successfully.');
      } catch (err) {
        alert(err.response?.data?.message || 'Error resetting password');
      }
    };

    const handleAddCustomerFileChange = (e) => {
      const file = e.target.files[0];
      if (file && file.size > 150 * 1024) {
        alert(`${e.target.name} must be less than 150KB`);
        e.target.value = null; // reset
        return;
      }
      setAddCustomerFiles({ ...addCustomerFiles, [e.target.name]: file });
    };

    const handleAddCustomerSubmit = async (e) => {
      e.preventDefault();
      if (!addCustomerFiles.photo) {
        alert("Photograph is required");
        return;
      }
      setLoading(true);
      const formData = new FormData();
      Object.keys(addCustomerData).forEach(key => formData.append(key, addCustomerData[key]));
      if (addCustomerFiles.photo) formData.append('photo', addCustomerFiles.photo);
      if (addCustomerFiles.aadhaarDoc) formData.append('aadhaarDoc', addCustomerFiles.aadhaarDoc);
      if (addCustomerFiles.voterIdDoc) formData.append('voterIdDoc', addCustomerFiles.voterIdDoc);
      if (addCustomerFiles.panDoc) formData.append('panDoc', addCustomerFiles.panDoc);

      try {
        await api.post('/api/customers', formData, {
          headers: { 'Content-Type': 'multipart/form-data' }
        });
        alert('Customer created successfully and credentials sent to customer email.');
        setAddCustomerData({
          name: '', whatsappNumber: '', mobileNumber: '', email: '',
          aadhaar: '', voterId: '', pan: '', maritalStatus: 'Unmarried', permanentAddress: '', password: ''
        });
        setAddCustomerFiles({ photo: null, aadhaarDoc: null, voterIdDoc: null, panDoc: null });
        setActiveTab('customers');
      } catch (err) {
        alert(err.response?.data?.message || 'Error adding customer');
      } finally {
        setLoading(false);
      }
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

    const handleDownloadLoanPDF = async (loanData, customer) => {
      const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
        import('jspdf'),
        import('jspdf-autotable')
      ]);
      const doc = new jsPDF();
      const logoData = await getLogoBase64();
      if (logoData) {
        doc.addImage(logoData, 'PNG', 14, 10, 20, 20); // small logo top left
        // Watermark in center (light opacity)
        doc.setGState(new doc.GState({ opacity: 0.1 }));
        doc.addImage(logoData, 'PNG', 50, 80, 100, 100);
        doc.setGState(new doc.GState({ opacity: 1 })); // reset
      }

      doc.setFontSize(22);
      doc.setTextColor(103, 60, 28); // #673c1c
      doc.text(`Shudhara Women Development Organization`, 38, 24);

      doc.setFontSize(16);
      doc.setTextColor(188, 123, 31); // #bc7b1f
      doc.text(`Full Loan History`, 14, 45);

      const paidList = (loanData.installments || []).filter(i => i.status === 'PAID');
      const totalPrincipalPaid = paidList.reduce((sum, i) => sum + (i.amount || 0), 0);
      const totalFinesPaid = paidList.reduce((sum, i) => sum + (i.fine || 0), 0);
      const totalPaid = totalPrincipalPaid + totalFinesPaid;

      // Customer Info
      doc.setFontSize(12);
      doc.setTextColor(0, 0, 0);
      doc.text(`Customer Name: ${customer.name}`, 14, 55);
      doc.text(`Customer ID: ${customer.customerId}`, 14, 62);
      doc.text(`Loan Amount: Rs. ${loanData.loan.approvedAmount}`, 14, 69);
      doc.text(`Duration: ${loanData.loan.duration}`, 14, 76);
      doc.text(`Payments Paid: ${paidList.length} / ${loanData.loan.totalInstallments}`, 120, 62);
      doc.text(`Total Paid So Far: Rs. ${totalPaid}${totalFinesPaid > 0 ? ` (incl. Rs. ${totalFinesPaid} fine)` : ''}`, 120, 69);
      let startTableY = 85;
      if (loanData.loan.loanReceivedDate) {
        doc.text(`Loan Received Date: ${new Date(loanData.loan.loanReceivedDate).toLocaleDateString('en-GB')}`, 14, 83);
        startTableY = 92;
      }

      const tableColumn = ["Due Date", "Amount (Rs)", "Fine (Rs)", "Status", "Payment Date"];
      const tableRows = [];

      loanData.installments.forEach(inst => {
        const fineDisplay = inst.fine > 0
          ? `Rs. ${inst.fine}`
          : (inst.overdueWaived ? 'Rs. 0 (Waived)' : '0');
        const statusDisplay = (inst.overdueWaived && inst.status === 'PENDING')
          ? 'PENDING (Overdue Waived)'
          : inst.status;
        tableRows.push([
          new Date(inst.dueDate).toLocaleDateString('en-GB'),
          inst.amount,
          fineDisplay,
          statusDisplay,
          inst.paymentDate ? new Date(inst.paymentDate).toLocaleDateString('en-GB') : '-'
        ]);
      });

      autoTable(doc, {
        head: [tableColumn],
        body: tableRows,
        startY: startTableY,
        styles: { fontSize: 10, halign: 'center' },
        headStyles: { fillColor: [188, 123, 31], textColor: [255, 255, 255] }, // #bc7b1f
        alternateRowStyles: { fillColor: [251, 248, 235] } // #fbf8eb
      });

      // Authority Signature
      const finalY = doc.lastAutoTable.finalY || 85;
      doc.setFontSize(12);
      doc.setTextColor(103, 60, 28);
      doc.text(`Authorized Signatory: _________________________`, 110, finalY + 40);

      doc.save(`LoanHistory_${customer.customerId}_${loanData.loan._id.substring(0, 6)}.pdf`);
    };

    const handleDownloadReceipt = async (installment, loanData, customer) => {
      const { default: jsPDF } = await import('jspdf');
      const doc = new jsPDF();
      const logoData = await getLogoBase64();
      if (logoData) {
        doc.addImage(logoData, 'PNG', 14, 10, 20, 20);
        doc.setGState(new doc.GState({ opacity: 0.1 }));
        doc.addImage(logoData, 'PNG', 50, 80, 100, 100);
        doc.setGState(new doc.GState({ opacity: 1 }));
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

      doc.text(`Customer Name: ${customer.name}`, 14, 60);
      doc.text(`Customer ID: ${customer.customerId}`, 14, 67);
      doc.text(`Loan Amount: Rs. ${loanData.loan.approvedAmount}`, 14, 74);
      let sepLineY = 85;
      let extraOffset = 0;
      if (loanData.loan.loanReceivedDate) {
        doc.text(`Loan Received Date: ${new Date(loanData.loan.loanReceivedDate).toLocaleDateString('en-GB')}`, 14, 81);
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

      doc.save(`Receipt_${customer.customerId}_${installment._id.substring(0, 6)}.pdf`);
    };

    const handleDeleteLoan = async (loanData, customer) => {
      const password = prompt('Enter your admin password to delete this loan history:');
      if (!password) {
        return;
      }

      // Auto-download PDF as requested
      handleDownloadLoanPDF(loanData, customer);

      try {
        await api.delete(`/api/loans/${loanData.loan._id}`, {
          data: { password }
        });
        alert('Loan history deleted successfully.');
        viewCustomerProfile(customer._id);
      } catch (err) {
        alert(err.response?.data?.message || 'Error deleting loan history');
      }
    };

    const getPaginationNumbers = (current, total) => {
      if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
      const pages = [1];
      if (current > 3) pages.push('...');
      for (let i = Math.max(2, current - 1); i <= Math.min(total - 1, current + 1); i++) {
        pages.push(i);
      }
      if (current < total - 2) pages.push('...');
      pages.push(total);
      return pages;
    };

    return (
      <div>
        <div className="flex justify-between items-center mb-8 relative gap-3">
          <h1 className="text-3xl font-bold text-[#7b481c]">{t('admin_dashboard')}</h1>

          <div className="flex items-center gap-2 relative">
            <button
              type="button"
              onClick={() => setShowUpiSettingsModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#d79e27] bg-[#fbf8eb] text-[#7b481c] hover:bg-[#f5eecc] text-xs sm:text-sm font-semibold shadow-xs transition cursor-pointer"
              title="Configure Admin UPI ID & QR Settings"
            >
              <Settings className="w-4 h-4 text-[#bc7b1f]" />
              <span className="hidden sm:inline">UPI Settings</span>
              {isValidUpiId(upiSettings.upiId) && (
                <span className="w-2 h-2 rounded-full bg-emerald-500" title={`Active: ${upiSettings.upiId}`} />
              )}
            </button>

            <div className="relative">
              <button
                onClick={() => setShowNotifications(!showNotifications)}
                className="p-2 rounded-full hover:bg-gray-100 transition relative"
              >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-7 w-7 text-[#bc7b1f]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
              </svg>
              {notifications.length > 0 && (
                <span className="absolute top-0 right-0 bg-red-600 text-white text-xs font-bold w-5 h-5 flex items-center justify-center rounded-full">
                  {notifications.length}
                </span>
              )}
            </button>

            {showNotifications && (
              <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-xl shadow-2xl border border-[#e1b73e] z-50 overflow-hidden">
                <div className="p-3 bg-[#f5eecc] border-b border-[#e1b73e] font-bold text-[#7b481c] flex items-center justify-between gap-2">
                  <span>Notifications ({notifications.length})</span>
                  {notifications.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearAllNotifications}
                      className="text-xs font-semibold text-[#965a1a] hover:text-[#673c1c] underline cursor-pointer"
                    >
                      Clear All
                    </button>
                  )}
                </div>
                <div className="max-h-96 overflow-y-auto divide-y divide-gray-100">
                  {notifications.length === 0 ? (
                    <div className="p-5 text-gray-500 text-sm text-center">No new notifications</div>
                  ) : (
                    notifications.map((notif) => {
                      const badgeMeta =
                        notif.type === 'upi_claimed'
                          ? { dot: 'bg-emerald-500', pill: 'bg-emerald-100 text-emerald-800', label: 'UPI Paid' }
                          : notif.type === 'loan_cancel'
                            ? { dot: 'bg-orange-500', pill: 'bg-orange-100 text-orange-800', label: 'Cancel Req' }
                            : notif.type === 'loan'
                              ? { dot: 'bg-amber-500', pill: 'bg-amber-100 text-amber-800', label: 'Loan Req' }
                              : notif.type === 'registration'
                                ? { dot: 'bg-blue-500', pill: 'bg-blue-100 text-blue-800', label: 'Registration' }
                                : notif.isOverdue
                                  ? { dot: 'bg-red-500', pill: 'bg-red-100 text-red-800', label: 'Overdue' }
                                  : { dot: 'bg-yellow-500', pill: 'bg-yellow-100 text-yellow-800', label: 'Due Soon' };

                      return (
                        <div
                          key={notif.id}
                          onClick={() => handleNotificationClick(notif)}
                          className="p-3 hover:bg-[#fbf8eb] cursor-pointer transition text-sm text-gray-800 flex items-start gap-2.5"
                        >
                          <span className={`w-2.5 h-2.5 mt-1.5 rounded-full shrink-0 ${badgeMeta.dot}`} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2 mb-0.5">
                              <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase ${badgeMeta.pill}`}>
                                {badgeMeta.label}
                              </span>
                              {notif.createdAt && (
                                <span className="text-[10px] text-gray-400 shrink-0">
                                  {new Date(notif.createdAt).toLocaleDateString('en-GB')}
                                </span>
                              )}
                            </div>
                            <p className="font-semibold text-[#673c1c] leading-snug break-words">
                              {notif.title || notif.message}
                            </p>
                            {notif.title && notif.message && (
                              <p className="text-xs text-gray-600 mt-0.5 break-words">
                                {notif.message}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-4 border-b border-gray-200 mb-6 overflow-x-auto">
          {['registrations', 'loans', 'customers', 'add_customer'].map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab === 'add_customer' ? 'add-customer' : tab)}
              className={`pb-2 px-4 font-medium capitalize whitespace-nowrap ${(activeTab === tab || (activeTab === 'add-customer' && tab === 'add_customer'))
                ? 'text-[#bc7b1f] border-b-2 border-[#bc7b1f]'
                : 'text-[#d79e27] hover:text-[#965a1a]'
                }`}
            >
              {t(tab)}
            </button>
          ))}
        </div>

        {loading && <div>Loading...</div>}
        {error && <div className="text-red-500 mb-4">{error}</div>}

        {/* REGISTRATIONS TAB */}
        {activeTab === 'registrations' && (
          <div className="space-y-6">
            {registrations.length === 0 && <p className="text-[#d79e27] text-center py-8">{t('no_pending_registrations')}</p>}
            {registrations.map(req => (
              <div
                key={req._id}
                id={`reg-card-${req._id}`}
                className={`bg-white p-8 rounded-xl shadow-sm border hover:shadow-md transition ${
                  highlightedNotifTarget?.regId === req._id ? 'ring-2 ring-[#bc7b1f] bg-[#fffdf5] border-[#bc7b1f]' : 'border-gray-100'
                }`}
              >
                <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
                  <div className="flex items-center gap-6">
                    <img src={req.photoUrl || 'https://via.placeholder.com/150'} alt="Applicant" className="w-24 h-24 rounded-full object-cover border-4 border-[#fbf8eb]" />
                    <div>
                      <h3 className="text-2xl font-bold text-[#7b481c]">{req.name}</h3>
                      <p className="text-[#bc7b1f] mt-1"><strong className="text-[#965a1a]">Email:</strong> {req.email} | <strong className="text-[#965a1a]">WhatsApp:</strong> {req.whatsappNumber}</p>
                      <p className="text-[#bc7b1f]"><strong className="text-[#965a1a]">Mobile:</strong> {req.mobileNumber} | <strong className="text-[#965a1a]">Address:</strong> {req.permanentAddress}</p>
                      <p className="text-[#bc7b1f] mt-2"><strong className="text-[#965a1a]">Aadhaar:</strong> {req.aadhaar} | <strong className="text-[#965a1a]">PAN:</strong> {req.pan}</p>
                    </div>
                  </div>
                  <div className="flex flex-col gap-3 min-w-[120px]">
                    <button onClick={() => handleApproveRegistration(req._id)} className="bg-[#bc7b1f] text-white px-4 py-2 rounded-lg font-medium hover:bg-emerald-700 transition hover:-translate-y-1 shadow-md hover:shadow-lg w-full shadow-sm">{t('approve')}</button>
                    <button onClick={() => handleRejectRegistration(req._id)} className="bg-red-50 text-red-600 border border-red-200 px-4 py-2 rounded-lg font-medium hover:bg-red-100 transition w-full">{t('reject')}</button>
                  </div>
                </div>

                {/* Document Links */}
                <div className="mt-6 border-t border-gray-100 pt-4">
                  <h4 className="text-sm font-bold text-[#d79e27] uppercase tracking-wider mb-3">Uploaded Documents</h4>
                  <div className="flex flex-wrap gap-3">
                    {req.photoUrl && (
                      <a href={req.photoUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2 bg-[#fbf8eb] text-[#965a1a] px-3 py-1.5 rounded-lg text-sm font-medium hover:bg-[#f5eecc] transition">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M4 3a2 2 0 00-2 2v10a2 2 0 002 2h12a2 2 0 002-2V5a2 2 0 00-2-2H4zm12 12H4l4-8 3 6 2-4 3 6z" clipRule="evenodd" /></svg>
                        Passport Photo
                      </a>
                    )}
                    {req.aadhaarDocUrl && (
                      <a href={req.aadhaarDocUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2 bg-[#fbf8eb] text-[#965a1a] px-3 py-1.5 rounded-lg text-sm font-medium hover:bg-[#f5eecc] transition">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z" clipRule="evenodd" /></svg>
                        Aadhaar Document
                      </a>
                    )}
                    {req.panDocUrl && (
                      <a href={req.panDocUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2 bg-[#fbf8eb] text-[#965a1a] px-3 py-1.5 rounded-lg text-sm font-medium hover:bg-[#f5eecc] transition">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z" clipRule="evenodd" /></svg>
                        PAN Document
                      </a>
                    )}
                    {req.voterIdDocUrl && (
                      <a href={req.voterIdDocUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2 bg-[#fbf8eb] text-[#965a1a] px-3 py-1.5 rounded-lg text-sm font-medium hover:bg-[#f5eecc] transition">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z" clipRule="evenodd" /></svg>
                        Voter Document
                      </a>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* LOANS TAB */}
        {activeTab === 'loans' && (
          <div className="space-y-4">
            {loanRequests.length === 0 && <p className="text-[#d79e27]">{t('no_pending_loans')}</p>}
            {loanRequests.map(req => (
              <div
                key={req._id}
                id={`loan-req-card-${req._id}`}
                className={`bg-white p-6 rounded shadow border transition ${
                  highlightedNotifTarget?.requestId === req._id ? 'ring-2 ring-[#bc7b1f] bg-[#fffdf5] border-[#bc7b1f]' : ''
                }`}
              >
                <div className="flex justify-between items-center">
                  <div>
                    <h3 className="text-lg font-bold text-[#7b481c]">
                      {t('customer')}: {req.customer?.name} ({req.customer?.customerId})
                      {req.cancellationRequested && (
                        <span className="ml-3 px-2 py-1 bg-red-100 text-red-800 text-xs rounded-full">Cancellation Requested</span>
                      )}
                    </h3>
                    <p className="text-[#bc7b1f]">{t('requested')}: ₹{req.requestedAmount} for {req.requestedDuration}</p>
                    <p className="text-[#bc7b1f]">{t('reason')}: {req.reason}</p>
                    <p className="text-sm text-gray-400">{t('date')}: {new Date(req.createdAt).toLocaleDateString('en-GB')}</p>
                  </div>
                  <div className="flex flex-col gap-2">
                    {!req.cancellationRequested ? (
                      <div className="flex gap-2">
                        <button
                          onClick={() => {
                            const isWeekly = (req.requestedDuration || '').toLowerCase().includes('week');
                            const today = new Date();
                            const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
                            const initialCompDate = calculateCompletionDate(todayStr, req.requestedDuration);

                            setSelectedLoanRequest(req);
                            setLoanConfig({
                              approvedAmount: req.requestedAmount,
                              duration: req.requestedDuration,
                              installmentAmount: '',
                              installmentFrequency: isWeekly ? 'Weekly' : 'Monthly',
                              startDate: todayStr,
                              completionDate: initialCompDate,
                              loanReceivedDate: ''
                            });
                          }}
                          className="bg-[#bc7b1f] text-white px-4 py-2 rounded hover:bg-emerald-700 transition shadow-sm font-medium"
                        >
                          {t('configure_approve')}
                        </button>
                        <button
                          onClick={() => handleRejectLoan(req._id)}
                          className="bg-red-50 text-red-600 border border-red-300 px-4 py-2 rounded hover:bg-red-100 transition shadow-sm font-medium"
                        >
                          Reject
                        </button>
                      </div>
                    ) : (
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleResolveCancellation(req._id, 'approve')}
                          className="bg-red-600 text-white px-3 py-1 rounded text-sm hover:bg-red-700"
                        >
                          Approve Cancel
                        </button>
                        <button
                          onClick={() => handleResolveCancellation(req._id, 'reject')}
                          className="bg-[#fbf8eb]0 text-white px-3 py-1 rounded text-sm hover:bg-gray-600"
                        >
                          Reject Cancel
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* CUSTOMERS TAB */}
        {activeTab === 'customers' && !selectedCustomer && (
          <div className="space-y-4">
            <div className="mb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <input
                type="text"
                placeholder={t('search_customer')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full md:w-1/2 border border-[#d79e27] rounded px-4 py-2 focus:outline-none focus:border-[#bc7b1f]"
              />
              <span className="text-sm text-[#965a1a] font-medium">
                {customerTotalCount} {customerTotalCount === 1 ? 'Customer' : 'Customers'} {searchQuery.trim() ? 'matched' : 'total'}
              </span>
            </div>
            {loading && customers.length === 0 ? (
              <p className="text-[#bc7b1f]">Loading customers...</p>
            ) : customers.length === 0 ? (
              <p className="text-[#d79e27]">{t('no_customers_found')}</p>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                  {customers.map(c => (
                    <div
                      key={c._id}
                      className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 hover:shadow-md hover:border-emerald-200 transition cursor-pointer flex flex-col items-center text-center"
                      onClick={() => viewCustomerProfile(c._id)}
                      onClick={() => viewCustomerProfile(c._id, c)}
                    >
                      <img
                        src={c.photoUrl || 'https://via.placeholder.com/150'}
                        alt={c.name}
                        className="w-14 h-14 rounded-full object-cover border-2 border-[#fbf8eb] mb-2"
                      />
                      <h3 className="font-bold text-sm text-[#7b481c] line-clamp-1">{c.name}</h3>
                      <span className="text-xs text-[#bc7b1f] font-medium mb-2">{c.customerId}</span>
                      <span className={`px-2.5 py-0.5 text-[11px] font-bold rounded-full ${c.status === 'ACTIVE' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                        {c.status}
                      </span>
                    </div>
                  ))}
                </div>

                {customerTotalPages > 1 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-gray-200 mt-4">
                    <span className="text-xs text-gray-500">
                      Page {customerPage} of {customerTotalPages}
                    </span>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        disabled={customerPage <= 1 || loading}
                        onClick={() => fetchCustomersPage(customerPage - 1, searchQuery)}
                        className="px-3 py-1.5 rounded-lg border border-[#d79e27] text-sm font-medium text-[#7b481c] bg-white hover:bg-[#fbf8eb] disabled:opacity-40 disabled:cursor-not-allowed transition"
                      >
                        Previous
                      </button>
                      {getPaginationNumbers(customerPage, customerTotalPages).map((item, idx) =>
                        item === '...' ? (
                          <span key={`ellipsis-${idx}`} className="px-2 text-gray-400">...</span>
                        ) : (
                          <button
                            key={item}
                            type="button"
                            disabled={loading}
                            onClick={() => fetchCustomersPage(item, searchQuery)}
                            className={`px-3 py-1.5 rounded-lg text-sm font-bold transition ${customerPage === item
                              ? 'bg-[#bc7b1f] text-white shadow-sm'
                              : 'border border-gray-200 bg-white text-[#7b481c] hover:bg-[#fbf8eb]'
                              }`}
                          >
                            {item}
                          </button>
                        )
                      )}
                      <button
                        type="button"
                        disabled={customerPage >= customerTotalPages || loading}
                        onClick={() => fetchCustomersPage(customerPage + 1, searchQuery)}
                        className="px-3 py-1.5 rounded-lg border border-[#d79e27] text-sm font-medium text-[#7b481c] bg-white hover:bg-[#fbf8eb] disabled:opacity-40 disabled:cursor-not-allowed transition"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* CUSTOMER PROFILE VIEW */}
        {selectedCustomer && (
          <div>
            <button onClick={() => setSelectedCustomer(null)} className="mb-4 text-[#bc7b1f] hover:underline">
              &larr; Back to Customers List
            </button>

            <div className="bg-white p-8 rounded-xl shadow-sm border border-gray-100 mb-8">
              <div className="flex flex-col md:flex-row gap-8 items-start md:items-center">
                <img
                  src={selectedCustomer.photoUrl || 'https://via.placeholder.com/150'}
                  alt={selectedCustomer.name}
                  className="w-32 h-32 rounded-xl object-cover shadow-sm border border-gray-200"
                />
                <div className="flex-1">
                  <div className="flex justify-between items-start">
                    <div>
                      <h2 className="text-3xl font-bold text-[#7b481c]">{selectedCustomer.name}</h2>
                      <span className="inline-block mt-2 text-lg text-[#bc7b1f] font-medium">{selectedCustomer.customerId}</span>
                      <span className={`ml-4 inline-block px-3 py-1 text-xs font-bold rounded-full ${selectedCustomer.status === 'ACTIVE' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                        {t('account_status')}: {selectedCustomer.status}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {selectedCustomer.status === 'ACTIVE' ? (
                        <button onClick={() => handleToggleCustomerStatus(selectedCustomer._id, selectedCustomer.status)} className="text-red-600 border-2 border-red-200 bg-red-50 px-4 py-2 rounded-lg hover:bg-red-100 transition font-medium">{t('deactivate')}</button>
                      ) : (
                        <button onClick={() => handleToggleCustomerStatus(selectedCustomer._id, selectedCustomer.status)} className="text-green-600 border-2 border-green-200 bg-green-50 px-4 py-2 rounded-lg hover:bg-green-100 transition font-medium">{t('activate')}</button>
                      )}
                      <button onClick={() => handleResetPassword(selectedCustomer._id)} className="text-[#7b481c] border-2 border-[#d79e27] bg-[#fbf8eb] px-4 py-2 rounded-lg hover:bg-[#f5eecc] transition font-medium">Reset Password</button>
                      <button
                        type="button"
                        onClick={() => generateCustomerFormPDF(selectedCustomer, getLogoBase64)}
                        className="text-white bg-[#bc7b1f] border-2 border-[#bc7b1f] px-4 py-2 rounded-lg hover:bg-[#965a1a] transition font-medium"
                      >
                        Download Form PDF
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-6">
                    <div className="space-y-2 text-[#bc7b1f]">
                      <p><strong className="text-[#7b481c]">Email:</strong> {selectedCustomer.email}</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <p><strong className="text-[#7b481c]">WhatsApp:</strong> {selectedCustomer.whatsappNumber || '-'}</p>
                        {selectedCustomer.whatsappNumber && (
                          <button
                            type="button"
                            onClick={() => copyPhoneText(selectedCustomer.whatsappNumber, 'whatsapp')}
                            className="text-xs px-2 py-0.5 rounded border border-[#d79e27] bg-[#fbf8eb] text-[#7b481c] hover:bg-[#f5eecc] font-semibold transition"
                          >
                            {copiedPhoneField === 'whatsapp' ? 'Copied!' : 'Copy'}
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p><strong className="text-[#7b481c]">Mobile:</strong> {selectedCustomer.mobileNumber || '-'}</p>
                        {selectedCustomer.mobileNumber && (
                          <button
                            type="button"
                            onClick={() => copyPhoneText(selectedCustomer.mobileNumber, 'mobile')}
                            className="text-xs px-2 py-0.5 rounded border border-[#d79e27] bg-[#fbf8eb] text-[#7b481c] hover:bg-[#f5eecc] font-semibold transition"
                          >
                            {copiedPhoneField === 'mobile' ? 'Copied!' : 'Copy'}
                          </button>
                        )}
                      </div>
                      {(selectedCustomer.whatsappNumber || selectedCustomer.mobileNumber) && (
                        <div>
                          <button
                            type="button"
                            onClick={() => {
                              const parts = [];
                              if (selectedCustomer.whatsappNumber) parts.push(`WhatsApp: ${selectedCustomer.whatsappNumber}`);
                              if (selectedCustomer.mobileNumber) parts.push(`Mobile: ${selectedCustomer.mobileNumber}`);
                              copyPhoneText(parts.join('\n'), 'all_phones');
                            }}
                            className="text-xs px-2.5 py-1 rounded-md border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 font-semibold transition inline-flex items-center gap-1"
                          >
                            {copiedPhoneField === 'all_phones' ? '✓ All Phone Numbers Copied!' : '📋 Copy All Phone Numbers'}
                          </button>
                        </div>
                      )}
                      <p><strong className="text-[#7b481c]">Address:</strong> {selectedCustomer.permanentAddress}</p>
                    </div>
                    <div className="space-y-2 text-[#bc7b1f]">
                      <p><strong className="text-[#7b481c]">Aadhaar:</strong> {selectedCustomer.aadhaar}</p>
                      <p><strong className="text-[#7b481c]">PAN:</strong> {selectedCustomer.pan}</p>

                      {/* CIBIL Score Display */}
                      <div className="mt-4 p-4 rounded-xl border border-gray-100 bg-[#fbf8eb] flex flex-col justify-center items-center">
                        <h4 className="text-sm font-bold text-[#d79e27] uppercase tracking-wider mb-2">CIBIL Score</h4>
                        <div className="flex items-center gap-3">
                          <span className="text-3xl font-bold text-[#7b481c]">{selectedCustomer.cibilScore || 600}</span>
                          {(() => {
                            const score = selectedCustomer.cibilScore || 600;
                            if (score <= 300) return <span className="px-3 py-1 bg-red-100 text-red-800 rounded-full text-xs font-bold uppercase tracking-wider">Bad</span>;
                            if (score <= 500) return <span className="px-3 py-1 bg-yellow-100 text-yellow-800 rounded-full text-xs font-bold uppercase tracking-wider">Moderate</span>;
                            if (score <= 700) return <span className="px-3 py-1 bg-[#f5eecc] text-[#7b481c] rounded-full text-xs font-bold uppercase tracking-wider">Good</span>;
                            return <span className="px-3 py-1 bg-[#f5eecc] text-emerald-800 rounded-full text-xs font-bold uppercase tracking-wider">Excellent</span>;
                          })()}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* EDIT CUSTOMER TOGGLE */}
              <div className="mt-6 flex justify-end mb-6">
                {!isEditingCustomer ? (
                  <button
                    onClick={() => {
                      setEditCustomerData({
                        name: selectedCustomer.name,
                        whatsappNumber: selectedCustomer.whatsappNumber,
                        mobileNumber: selectedCustomer.mobileNumber,
                        email: selectedCustomer.email,
                        aadhaar: selectedCustomer.aadhaar,
                        voterId: selectedCustomer.voterId,
                        pan: selectedCustomer.pan,
                        maritalStatus: selectedCustomer.maritalStatus,
                        permanentAddress: selectedCustomer.permanentAddress,
                        cibilScore: selectedCustomer.cibilScore
                      });
                      setIsEditingCustomer(true);
                    }}
                    className="bg-[#bc7b1f] text-white px-6 py-2 rounded-lg font-medium hover:bg-[#965a1a] transition hover:-translate-y-1 shadow-md hover:shadow-lg"
                  >
                    Edit Customer Details
                  </button>
                ) : (
                  <button onClick={() => setIsEditingCustomer(false)} className="bg-[#efdf9e] text-[#7b481c] px-6 py-2 rounded-lg font-medium hover:bg-gray-300 transition">
                    Cancel Edit
                  </button>
                )}
              </div>

              {/* EDIT CUSTOMER FORM */}
              {isEditingCustomer && (
                <form onSubmit={handleEditCustomerSubmit} className="bg-[#fbf8eb]/50 p-6 rounded-xl border border-[#f5eecc] mb-8">
                  <h4 className="text-xl font-bold text-[#7b481c] mb-4">Edit Information</h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <input type="text" placeholder="Full Name" value={editCustomerData.name} onChange={e => setEditCustomerData({ ...editCustomerData, name: e.target.value })} className="p-3 border rounded-lg" required />
                    <input type="email" placeholder="Email" value={editCustomerData.email} onChange={e => setEditCustomerData({ ...editCustomerData, email: e.target.value })} className="p-3 border rounded-lg" />
                    <input type="text" placeholder={t('mobile_number') || "Mobile Number"} value={editCustomerData.mobileNumber} onChange={e => setEditCustomerData({ ...editCustomerData, mobileNumber: e.target.value })} className="p-3 border rounded-lg" required />
                    <input type="text" placeholder="WhatsApp Number" value={editCustomerData.whatsappNumber} onChange={e => setEditCustomerData({ ...editCustomerData, whatsappNumber: e.target.value })} className="p-3 border rounded-lg" required />
                    <input type="text" placeholder="Aadhaar Number" value={editCustomerData.aadhaar} onChange={e => setEditCustomerData({ ...editCustomerData, aadhaar: e.target.value })} className="p-3 border rounded-lg" required />
                    <input type="text" placeholder="PAN Number" value={editCustomerData.pan} onChange={e => setEditCustomerData({ ...editCustomerData, pan: e.target.value })} className="p-3 border rounded-lg" required />
                    <input type="text" placeholder="Voter ID" value={editCustomerData.voterId} onChange={e => setEditCustomerData({ ...editCustomerData, voterId: e.target.value })} className="p-3 border rounded-lg" />
                    <input type="number" placeholder="CIBIL Score" min="150" max="800" value={editCustomerData.cibilScore || ''} onChange={e => setEditCustomerData({ ...editCustomerData, cibilScore: e.target.value })} className="p-3 border rounded-lg" />
                    <select value={editCustomerData.maritalStatus} onChange={e => setEditCustomerData({ ...editCustomerData, maritalStatus: e.target.value })} className="p-3 border rounded-lg">
                      <option value="Unmarried">Unmarried</option>
                      <option value="Married">Married</option>
                    </select>
                    <textarea placeholder="Permanent Address" value={editCustomerData.permanentAddress} onChange={e => setEditCustomerData({ ...editCustomerData, permanentAddress: e.target.value })} className="p-3 border rounded-lg" rows="1" required></textarea>
                  </div>

                  <h4 className="text-lg font-bold text-[#7b481c] mt-6 mb-4">Update Documents (Optional - leave blank to keep existing)</h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="flex flex-col"><label className="text-sm font-medium text-[#965a1a]">Passport Photo</label><input type="file" name="photo" onChange={handleEditCustomerFileChange} accept=".jpg,.jpeg,.png" className="p-2 border rounded-lg bg-white" /></div>
                    <div className="flex flex-col"><label className="text-sm font-medium text-[#965a1a]">Aadhaar Doc</label><input type="file" name="aadhaarDoc" onChange={handleEditCustomerFileChange} accept=".jpg,.jpeg,.png" className="p-2 border rounded-lg bg-white" /></div>
                    <div className="flex flex-col"><label className="text-sm font-medium text-[#965a1a]">PAN Doc</label><input type="file" name="panDoc" onChange={handleEditCustomerFileChange} accept=".jpg,.jpeg,.png" className="p-2 border rounded-lg bg-white" /></div>
                    <div className="flex flex-col"><label className="text-sm font-medium text-[#965a1a]">Voter Doc</label><input type="file" name="voterIdDoc" onChange={handleEditCustomerFileChange} accept=".jpg,.jpeg,.png" className="p-2 border rounded-lg bg-white" /></div>
                  </div>

                  <button type="submit" disabled={loading} className="mt-6 w-full bg-[#bc7b1f] text-white font-bold py-3 rounded-lg hover:bg-emerald-700 transition hover:-translate-y-1 shadow-md hover:shadow-lg">
                    {loading ? 'Saving Changes...' : 'Save Changes'}
                  </button>
                </form>
              )}

              {/* Document Links */}
              <div className="mt-8 border-t border-gray-100 pt-6">
                <h4 className="text-lg font-bold text-[#7b481c] mb-4">Uploaded Documents</h4>
                <div className="flex flex-wrap gap-4">
                  {selectedCustomer.photoUrl && (
                    <a href={selectedCustomer.photoUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2 bg-[#fbf8eb] text-[#965a1a] px-4 py-2 rounded-lg hover:bg-[#f5eecc] transition font-medium">
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M4 3a2 2 0 00-2 2v10a2 2 0 002 2h12a2 2 0 002-2V5a2 2 0 00-2-2H4zm12 12H4l4-8 3 6 2-4 3 6z" clipRule="evenodd" /></svg>
                      Passport Photo
                    </a>
                  )}
                  {selectedCustomer.aadhaarDocUrl && (
                    <a href={selectedCustomer.aadhaarDocUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2 bg-[#fbf8eb] text-[#965a1a] px-4 py-2 rounded-lg hover:bg-[#f5eecc] transition font-medium">
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z" clipRule="evenodd" /></svg>
                      Aadhaar Document
                    </a>
                  )}
                  {selectedCustomer.panDocUrl && (
                    <a href={selectedCustomer.panDocUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2 bg-[#fbf8eb] text-[#965a1a] px-4 py-2 rounded-lg hover:bg-[#f5eecc] transition font-medium">
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z" clipRule="evenodd" /></svg>
                      PAN Document
                    </a>
                  )}
                  {selectedCustomer.voterIdDocUrl && (
                    <a href={selectedCustomer.voterIdDocUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2 bg-[#fbf8eb] text-[#965a1a] px-4 py-2 rounded-lg hover:bg-[#f5eecc] transition font-medium">
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z" clipRule="evenodd" /></svg>
                      Voter Document
                    </a>
                  )}
                </div>
              </div>
            </div>

            <h3 className="text-xl font-bold mb-4">{t('loan_history')}</h3>
            {selectedCustomer.loansData?.length === 0 && <p className="text-[#d79e27]">{t('no_loan_history')}</p>}
            {(profileLoading || selectedCustomer._loadingDetails) && selectedCustomer.loansData?.length === 0 ? (
              <div className="bg-white p-6 rounded-xl border border-gray-100 text-[#bc7b1f] font-medium">
                Loading customer details &amp; loan history...
              </div>
            ) : selectedCustomer.loansData?.length === 0 ? (
              <p className="text-[#d79e27]">{t('no_loan_history')}</p>
            ) : null}

            <div className="space-y-6">
              {selectedCustomer.loansData?.map(data => {
                const paidInstallments = data.installments.filter(i => i.status === 'PAID');
                const totalPrincipalPaid = paidInstallments.reduce((sum, i) => sum + (i.amount || 0), 0);
                const totalFinesPaid = paidInstallments.reduce((sum, i) => sum + (i.fine || 0), 0);
                const totalPaid = totalPrincipalPaid + totalFinesPaid;
                const isExpanded = expandedLoans[data.loan._id];
                return (
                  <div key={data.loan._id} className="bg-white rounded border overflow-hidden shadow-sm">
                    <div
                      className="bg-[#fbf8eb] p-4 border-b flex justify-between items-center cursor-pointer hover:bg-[#f5eecc] transition"
                      onClick={() => toggleLoan(data.loan._id)}
                    >
                      <div>
                        <h4 className="font-bold text-[#7b481c] flex items-center gap-2">
                          <svg xmlns="http://www.w3.org/2000/svg" className={`h-5 w-5 transition-transform ${isExpanded ? 'rotate-90' : ''}`} viewBox="0 0 20 20" fill="currentColor">
                            <path fillRule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clipRule="evenodd" />
                          </svg>
                          Loan: ₹{data.loan.approvedAmount}
                        </h4>
                        <p className="text-sm text-[#bc7b1f] ml-7">
                          Start Date: {new Date(data.loan.startDate).toLocaleDateString('en-GB')} | Duration: {data.loan.duration} | Status: {data.loan.status}
                        </p>
                        <p className="text-sm font-bold text-green-700 ml-7 mt-1">
                          Payments Made: {paidInstallments.length} / {data.loan.totalInstallments} | Total Paid So Far: ₹{totalPaid}
                          {totalFinesPaid > 0 && (
                            <span className="text-xs font-normal text-gray-600 ml-1">(₹{totalPrincipalPaid} + ₹{totalFinesPaid} fine)</span>
                          )}
                        </p>

                        {/* Loan Received Date in Collapsed Header */}
                        <div className="ml-7 mt-2 flex flex-wrap items-center gap-2" onClick={e => e.stopPropagation()}>
                          {data.loan.loanReceivedDate ? (
                            <span className="text-xs font-semibold text-emerald-900 bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 rounded-full inline-flex items-center gap-1.5 shadow-xs">
                              <span>💰 {t('loan_received_date')}:</span>
                              <span className="font-bold">{formatDateDDMMYYYY(data.loan.loanReceivedDate.split('T')[0])}</span>
                            </span>
                          ) : (
                            <span className="text-xs font-semibold text-amber-900 bg-amber-100 border border-amber-300 px-2.5 py-1 rounded-md inline-flex items-center gap-1 shadow-xs">
                              ⚠️ {t('please_add_loan_received_date')}
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={(e) => handleStartEditReceivedDate(data.loan, e)}
                            className="text-xs bg-[#f5eecc] hover:bg-[#ebdca0] text-[#965a1a] px-2.5 py-0.5 rounded border border-[#d79e27] font-semibold transition shadow-xs"
                          >
                            {data.loan.loanReceivedDate ? `✏️ ${t('edit_date')}` : `+ ${t('set_date')}`}
                          </button>
                        </div>

                        {/* Inline Editor for Loan Received Date */}
                        {editingLoanReceivedDateId === data.loan._id && (
                          <div className="ml-7 mt-2 p-3 bg-amber-50 border border-amber-300 rounded-lg flex flex-wrap items-center gap-2 shadow-sm" onClick={e => e.stopPropagation()}>
                            <label className="text-xs font-bold text-[#7b481c]">
                              {t('loan_received_date')}:
                            </label>
                            <input
                              type="date"
                              value={loanReceivedDateInput}
                              onChange={e => setLoanReceivedDateInput(e.target.value)}
                              className="border border-[#d79e27] rounded px-2 py-1 text-xs bg-white"
                            />
                            {loanReceivedDateInput && (
                              <span className="text-xs font-bold text-[#bc7b1f] bg-[#f5eecc] px-2 py-0.5 rounded">
                                {formatDateDDMMYYYY(loanReceivedDateInput)} (DD-MM-YYYY)
                              </span>
                            )}
                            <button
                              type="button"
                              disabled={savingLoanReceivedDate}
                              onClick={(e) => handleSaveLoanReceivedDate(data.loan._id, e)}
                              className="bg-green-600 hover:bg-green-700 text-white text-xs font-bold px-3 py-1 rounded transition shadow-sm"
                            >
                              {savingLoanReceivedDate ? 'Saving...' : 'Save'}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); setEditingLoanReceivedDateId(null); }}
                              className="text-xs text-gray-600 hover:text-gray-900 px-2 py-1 font-medium"
                            >
                              {t('cancel')}
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="text-right flex flex-col items-end gap-2">
                        <p className="text-sm font-medium">{paidInstallments.length} / {data.loan.totalInstallments} Payments Paid</p>
                        <div className="flex gap-2" onClick={(e) => e.stopPropagation()}>
                          <button
                            onClick={() => handleDownloadLoanPDF(data, selectedCustomer)}
                            className="text-xs bg-[#bc7b1f] text-white px-2 py-1 rounded hover:bg-[#965a1a] transition hover:-translate-y-1 shadow-md hover:shadow-lg"
                          >
                            Download PDF
                          </button>
                          <button
                            onClick={() => {
                              openWhatsAppDialog({
                                customerId: selectedCustomer.customerId,
                                customerName: selectedCustomer.name,
                                phone: selectedCustomer.whatsappNumber || '',
                                actionTitle: 'Loan Approved / Active Record',
                                actionDetails: `Loan Amount: ₹${data.loan.approvedAmount}, Duration: ${data.loan.duration}, Total Installments: ${data.loan.totalInstallments}. Status: ${data.loan.status}.`,
                                dateObj: data.loan.startDate
                              });
                            }}
                            title="Open WhatsApp / SMS Message Template"
                            className="text-xs bg-green-50 text-green-700 border border-green-300 px-2 py-1 rounded hover:bg-green-100 transition flex items-center gap-1 font-medium shadow-sm"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                            </svg>
                            Message
                          </button>
                          <button
                            onClick={() => handleDeleteLoan(data, selectedCustomer)}
                            className="text-xs bg-red-600 text-white px-2 py-1 rounded hover:bg-red-700 transition"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="overflow-x-auto relative">
                        {/* Expanded Loan Received Date Status Bar */}
                        <div className="bg-[#fffdf5] px-4 py-2.5 border-b border-[#f5eecc] flex flex-wrap justify-between items-center gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold uppercase tracking-wider text-[#965a1a]">{t('loan_received_date')}:</span>
                            {data.loan.loanReceivedDate ? (
                              <span className="text-xs font-bold text-emerald-900 bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 rounded">
                                {formatDateDDMMYYYY(data.loan.loanReceivedDate.split('T')[0])} (DD-MM-YYYY)
                              </span>
                            ) : (
                              <span className="text-xs text-amber-900 bg-amber-100 border border-amber-300 px-2.5 py-0.5 rounded font-semibold">
                                ⚠️ {t('please_add_loan_received_date')}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={(e) => handleStartEditReceivedDate(data.loan, e)}
                            className="text-xs bg-[#f5eecc] hover:bg-[#ebdca0] text-[#965a1a] px-2.5 py-1 rounded border border-[#d79e27] font-semibold transition"
                          >
                            {data.loan.loanReceivedDate ? `✏️ ${t('edit_date')}` : `+ ${t('set_date')}`}
                          </button>
                        </div>
                        {selectedInstallments.length > 0 && (
                          <div className="bg-[#f5eecc] p-3 border-b flex justify-between items-center">
                            <span className="font-medium text-[#7b481c]">{selectedInstallments.length} installment(s) selected</span>
                            <button
                              onClick={handleBulkMarkPaid}
                              className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded font-medium shadow transition text-sm"
                            >
                              Mark Selected as Paid
                            </button>
                          </div>
                        )}
                        <table className="min-w-full text-sm divide-y divide-gray-200">
                          <thead className="bg-[#f5eecc]">
                            <tr>
                              <th className="px-4 py-2 text-left text-[#bc7b1f] w-10"></th>
                              <th className="px-4 py-2 text-left text-[#bc7b1f]">Due Date</th>
                              <th className="px-4 py-2 text-left text-[#bc7b1f]">Amount</th>
                              <th className="px-4 py-2 text-left text-[#bc7b1f]">Fine</th>
                              <th className="px-4 py-2 text-left text-[#bc7b1f]">Status</th>
                              <th className="px-4 py-2 text-left text-[#bc7b1f]">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-200">
                            {data.installments.map(inst => (
                              <tr
                                key={inst._id}
                                id={`inst-row-${inst._id}`}
                                className={
                                  highlightedNotifTarget?.installmentId === inst._id
                                    ? 'bg-amber-50/90 ring-2 ring-inset ring-amber-400 transition'
                                    : inst.customerPaidByUpi && inst.status !== 'PAID'
                                      ? 'bg-emerald-50/40'
                                      : ''
                                }
                              >
                                <td className="px-4 py-2">
                                  {inst.status !== 'PAID' && (
                                    <input
                                      type="checkbox"
                                      checked={selectedInstallments.includes(inst._id)}
                                      onChange={(e) => {
                                        if (e.target.checked) {
                                          setSelectedInstallments([...selectedInstallments, inst._id]);
                                        } else {
                                          setSelectedInstallments(selectedInstallments.filter(id => id !== inst._id));
                                        }
                                      }}
                                      className="rounded text-[#bc7b1f] focus:ring-[#bc7b1f]"
                                    />
                                  )}
                                </td>
                                <td className="px-4 py-2">{new Date(inst.dueDate).toLocaleDateString('en-GB')}</td>
                                <td className="px-4 py-2">
                                  <span className="font-semibold">₹{inst.amount}</span>
                                  {inst.fine > 0 && inst.status !== 'PAID' && (
                                    <div className="text-xs text-red-600 font-bold">
                                      Total: ₹{inst.amount + inst.fine}
                                    </div>
                                  )}
                                </td>
                                <td className="px-4 py-2 text-red-600 font-bold">
                                  {inst.fine > 0 ? (
                                    <span className="bg-red-50 text-red-700 px-2 py-0.5 rounded border border-red-200 text-xs">
                                      ₹{inst.fine}
                                    </span>
                                  ) : '-'}
                                </td>
                                <td className="px-4 py-2">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className={`px-2 py-1 rounded text-xs ${inst.status === 'PAID' ? 'bg-green-100 text-green-800' :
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
                                      {inst.customerPaidByUpi && inst.status !== 'PAID' && (
                                        <span className="px-2 py-0.5 rounded text-[11px] bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold">
                                          ✓ Customer: Completed by UPI
                                        </span>
                                      )}
                                    </div>
                                    {inst.customerPaidByUpi && inst.status !== 'PAID' && (inst.customerUpiNote || inst.customerPaidByUpiAt) && (
                                      <div className="text-[11px] text-emerald-800 mt-1">
                                        {inst.customerUpiNote && <span className="font-medium block">Ref: {inst.customerUpiNote}</span>}
                                        {inst.customerPaidByUpiAt && (
                                          <span className="text-[10px] text-emerald-700">
                                            Reported {new Date(inst.customerPaidByUpiAt).toLocaleString('en-GB')}
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </td>
                                  <td className="px-4 py-2">
                                    {inst.status !== 'PAID' && (
                                      <div className="space-y-2">
                                        <div className="flex flex-wrap items-center gap-2">
                                          <button
                                            onClick={() => handleMarkPaid(inst._id, inst.customerPaidByUpi ? 'Online' : 'Cash')}
                                            className="text-[#bc7b1f] hover:underline font-medium"
                                          >
                                            Mark Paid
                                          </button>
                                        {(inst.status === 'OVERDUE' || (inst.fine || 0) > 0) && (
                                          <button
                                            onClick={() => handleCancelOverdue(inst)}
                                            className="text-xs bg-red-50 text-red-700 border border-red-200 px-2 py-0.5 rounded hover:bg-red-100 transition font-medium"
                                          >
                                            Cancel Overdue
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() => openPrePaymentWhatsAppDialog({ customer: selectedCustomer, installment: inst })}
                                          title="Send Pre-Payment WhatsApp Reminder with UPI QR"
                                          className="text-xs bg-green-50 text-green-700 border border-green-300 px-2 py-1 rounded hover:bg-green-100 transition flex items-center gap-1 font-medium shadow-sm hover:shadow"
                                        >
                                          <svg xmlns="http://www.w3.org/2000/svg" className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                                          </svg>
                                          Message
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (editingQrInstId === inst._id) {
                                              setEditingQrInstId(null);
                                              setQrAmountInput('');
                                            } else {
                                              setEditingQrInstId(inst._id);
                                              setQrAmountInput(
                                                inst.customQrAmount !== null && inst.customQrAmount !== undefined
                                                  ? String(inst.customQrAmount)
                                                  : ''
                                              );
                                            }
                                          }}
                                          title="Set custom QR payment amount for this installment (leaves table amount unchanged)"
                                          className={`text-xs px-2 py-1 rounded border transition flex items-center gap-1 font-medium shadow-sm ${
                                            inst.customQrAmount !== null && inst.customQrAmount !== undefined
                                              ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                                              : 'bg-[#fbf8eb] text-[#7b481c] border-[#d79e27] hover:bg-[#f5eecc]'
                                          }`}
                                        >
                                          <QrCode className="w-3 h-3" />
                                          <span>
                                            Set Amount
                                            {inst.customQrAmount !== null && inst.customQrAmount !== undefined
                                              ? inst.customQrAmount === 0
                                                ? ' (Open)'
                                                : ` (₹${inst.customQrAmount})`
                                              : ''}
                                          </span>
                                        </button>
                                      </div>

                                      {editingQrInstId === inst._id && (
                                        <div className="p-2.5 bg-[#fbf8eb] border border-[#e1b73e] rounded-lg flex flex-wrap items-center gap-2 text-xs">
                                          <span className="font-semibold text-[#7b481c]">QR Amount (₹):</span>
                                          <input
                                            type="number"
                                            min="0"
                                            step="any"
                                            value={qrAmountInput}
                                            onChange={(e) => setQrAmountInput(e.target.value)}
                                            placeholder={`Default ₹${inst.amount + (inst.fine || 0)} | 0 = Open`}
                                            className="w-40 border border-[#d79e27] rounded px-2 py-1 text-xs bg-white text-[#673c1c]"
                                          />
                                          <button
                                            type="button"
                                            disabled={savingQrAmount}
                                            onClick={() => handleSaveQrAmount(inst._id, false)}
                                            className="bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 rounded font-semibold transition disabled:opacity-50"
                                          >
                                            {savingQrAmount ? 'Saving...' : 'Save'}
                                          </button>
                                          <button
                                            type="button"
                                            disabled={savingQrAmount}
                                            onClick={() => handleSaveQrAmount(inst._id, true)}
                                            className="bg-white hover:bg-gray-100 text-[#7b481c] border border-[#d79e27] px-2.5 py-1 rounded font-semibold transition disabled:opacity-50"
                                            title="Revert QR back to original installment + fine amount"
                                          >
                                            Reset
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setEditingQrInstId(null);
                                              setQrAmountInput('');
                                            }}
                                            className="text-gray-500 hover:text-gray-800 px-1.5 py-1 font-medium"
                                          >
                                            Cancel
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  )}
                                  {inst.status === 'PAID' && (
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="text-[#d79e27]">Paid on {new Date(inst.paymentDate).toLocaleDateString('en-GB')}</span>
                                      <button
                                        onClick={() => handleDownloadReceipt(inst, data, selectedCustomer)}
                                        className="text-xs bg-[#fbf8eb] text-[#bc7b1f] border border-[#bc7b1f] px-2 py-1 rounded hover:bg-[#f5eecc] transition flex items-center gap-1 font-medium shadow-sm hover:shadow"
                                      >
                                        <svg xmlns="http://www.w3.org/2000/svg" className="h-3 w-3" viewBox="0 0 20 20" fill="currentColor">
                                          <path fillRule="evenodd" d="M3 17a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm3.293-7.707a1 1 0 011.414 0L9 10.586V3a1 1 0 112 0v7.586l1.293-1.293a1 1 0 111.414 1.414l-3 3a1 1 0 01-1.414 0l-3-3a1 1 0 010-1.414z" clipRule="evenodd" />
                                        </svg>
                                        Receipt
                                      </button>
                                      <button
                                        onClick={() => {
                                          const fineText = (inst.fine || 0) > 0
                                            ? ` (Amount: ₹${inst.amount} + Late Fine: ₹${inst.fine} = Total Paid: ₹${inst.amount + inst.fine})`
                                            : inst.overdueWaived
                                              ? ` Amount: ₹${inst.amount} (Overdue Waived)`
                                              : ` Amount: ₹${inst.amount}`;
                                          openWhatsAppDialog({
                                            customerId: selectedCustomer.customerId,
                                            customerName: selectedCustomer.name,
                                            phone: selectedCustomer.whatsappNumber || '',
                                            actionTitle: 'Installment Payment Received',
                                            actionDetails: `Installment marked as PAID via ${inst.paymentMethod || 'Cash'}.${fineText}.`,
                                            dateObj: inst.paymentDate
                                          });
                                        }}
                                        title="Open WhatsApp / SMS Message Template"
                                        className="text-xs bg-green-50 text-green-700 border border-green-300 px-2 py-1 rounded hover:bg-green-100 transition flex items-center gap-1 font-medium shadow-sm hover:shadow"
                                      >
                                        <svg xmlns="http://www.w3.org/2000/svg" className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                                        </svg>
                                        Message
                                      </button>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* LOAN APPROVAL MODAL */}
        {selectedLoanRequest && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
            <div className="bg-[#fbf8eb] rounded-xl shadow-lg border border-[#e1b73e]-xl max-w-lg w-full p-6">
              <h3 className="text-xl font-bold mb-4">{t('configure_loan_schedule')}</h3>
              <p className="mb-4 text-[#bc7b1f]">
                {t('requested')}: ₹{selectedLoanRequest.requestedAmount} for {selectedLoanRequest.requestedDuration}
              </p>

              <form onSubmit={handleApproveLoan} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[#965a1a]">{t('approved_amount')}</label>
                    <input type="number" required value={loanConfig.approvedAmount} onChange={e => setLoanConfig({ ...loanConfig, approvedAmount: e.target.value })} className="mt-1 w-full border border-[#d79e27] rounded-lg px-4 py-2 transition hover:border-[#bc7b1f]" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#965a1a]">{t('final_duration')}</label>
                    <input type="text" required value={loanConfig.duration} onChange={e => handleDurationChange(e.target.value)} placeholder="e.g. 6 months" className="mt-1 w-full border border-[#d79e27] rounded-lg px-4 py-2 transition hover:border-[#bc7b1f]" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#965a1a]">{t('installment_amount')}</label>
                    <input type="number" required value={loanConfig.installmentAmount} onChange={e => setLoanConfig({ ...loanConfig, installmentAmount: e.target.value })} className="mt-1 w-full border border-[#d79e27] rounded-lg px-4 py-2 transition hover:border-[#bc7b1f]" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#965a1a]">{t('frequency')}</label>
                    <select required value={loanConfig.installmentFrequency} onChange={e => handleDatesChange('installmentFrequency', e.target.value)} className="mt-1 w-full border border-[#d79e27] rounded-lg px-4 py-2 transition hover:border-[#bc7b1f]">
                      <option value="Monthly">{t('monthly')}</option>
                      <option value="Weekly">{t('weekly')}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#965a1a]">
                      {t('start_date')}
                      {loanConfig.startDate && (
                        <span className="text-xs text-[#bc7b1f] ml-1.5 font-bold bg-[#f5eecc] px-2 py-0.5 rounded">
                          {formatDateDDMMYYYY(loanConfig.startDate)} (DD-MM-YYYY)
                        </span>
                      )}
                    </label>
                    <input type="date" required value={loanConfig.startDate} onChange={e => handleDatesChange('startDate', e.target.value)} className="mt-1 w-full border border-[#d79e27] rounded-lg px-4 py-2 transition hover:border-[#bc7b1f]" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#965a1a]">
                      {t('completion_date')}
                      {loanConfig.completionDate && (
                        <span className="text-xs text-[#bc7b1f] ml-1.5 font-bold bg-[#f5eecc] px-2 py-0.5 rounded">
                          {formatDateDDMMYYYY(loanConfig.completionDate)} (DD-MM-YYYY)
                        </span>
                      )}
                    </label>
                    <input type="date" required value={loanConfig.completionDate} onChange={e => handleDatesChange('completionDate', e.target.value)} className="mt-1 w-full border border-[#d79e27] rounded-lg px-4 py-2 transition hover:border-[#bc7b1f]" />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-sm font-medium text-[#965a1a]">
                      {t('loan_received_date')} (Optional - Date loan was actually given)
                      {loanConfig.loanReceivedDate && (
                        <span className="text-xs text-[#bc7b1f] ml-1.5 font-bold bg-[#f5eecc] px-2 py-0.5 rounded">
                          {formatDateDDMMYYYY(loanConfig.loanReceivedDate)} (DD-MM-YYYY)
                        </span>
                      )}
                    </label>
                    <input
                      type="date"
                      value={loanConfig.loanReceivedDate || ''}
                      onChange={e => setLoanConfig({ ...loanConfig, loanReceivedDate: e.target.value })}
                      className="mt-1 w-full border border-[#d79e27] rounded-lg px-4 py-2 transition hover:border-[#bc7b1f]"
                    />
                    <p className="text-[11px] text-gray-500 mt-1">If not entered now, you can add or edit it anytime in the Loan History.</p>
                  </div>
                </div>

                <div className="mt-6 flex justify-end gap-3">
                  <button type="button" onClick={() => setSelectedLoanRequest(null)} className="px-4 py-2 text-[#bc7b1f]">{t('cancel')}</button>
                  <button type="submit" className="bg-[#bc7b1f] text-white px-4 py-2 rounded hover:bg-emerald-700">{t('generate_approve')}</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ADD CUSTOMER TAB */}
        {activeTab === 'add-customer' && (
          <div className="bg-white p-6 rounded shadow border max-w-4xl">
            <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
              <h2 className="text-xl font-bold">{t('register_new_customer')}</h2>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowFormScanModal(true)}
                  className="inline-flex items-center gap-1.5 text-sm text-white bg-[#bc7b1f] border-2 border-[#bc7b1f] px-4 py-2 rounded-lg hover:bg-[#965a1a] transition font-semibold cursor-pointer"
                >
                  <ScanLine className="w-4 h-4" />
                  Scan Filled Form (Auto-Fill)
                </button>
                <button
                  type="button"
                  onClick={() => generateCustomerFormPDF(null, getLogoBase64)}
                  className="text-sm text-[#7b481c] border-2 border-[#d79e27] bg-[#fbf8eb] px-4 py-2 rounded-lg hover:bg-[#f5eecc] transition font-semibold"
                >
                  Download Blank Form (PDF)
                </button>
              </div>
            </div>
            <p className="text-xs text-[#965a1a] bg-[#fbf8eb] border border-[#e8d5a7] rounded-lg px-3 py-2 mb-4">
              Tip: Click <strong>Scan Filled Form</strong> to open Camera or Upload Photo (frame <strong>Full Name → Permanent Address</strong>). Only readable fields will auto-fill; unreadable fields stay blank and pictures are uploaded manually below.
            </p>
            <form onSubmit={handleAddCustomerSubmit} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-[#965a1a]">{t('full_name')}</label>
                  <input type="text" required value={addCustomerData.name} onChange={e => setAddCustomerData({ ...addCustomerData, name: e.target.value })} className="mt-1 w-full border border-[#d79e27] rounded-lg px-4 py-2 transition hover:border-[#bc7b1f]" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#965a1a]">{t('email_address')} (Optional)</label>
                  <input type="email" value={addCustomerData.email} onChange={e => setAddCustomerData({ ...addCustomerData, email: e.target.value })} pattern="[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$" className="mt-1 w-full border border-[#d79e27] rounded-lg px-4 py-2 transition hover:border-[#bc7b1f]" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#965a1a]">{t('whatsapp_number')}</label>
                  <input type="text" required value={addCustomerData.whatsappNumber} onChange={e => setAddCustomerData({ ...addCustomerData, whatsappNumber: e.target.value })} maxLength="10" minLength="10" pattern="\d{10}" title="Must be exactly 10 digits" className="mt-1 w-full border border-[#d79e27] rounded-lg px-4 py-2 transition hover:border-[#bc7b1f]" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#965a1a]">{t('mobile_number') || "Mobile Number"}</label>
                  <input type="text" required value={addCustomerData.mobileNumber} onChange={e => setAddCustomerData({ ...addCustomerData, mobileNumber: e.target.value })} maxLength="10" minLength="10" pattern="\d{10}" title="Must be exactly 10 digits" className="mt-1 w-full border border-[#d79e27] rounded-lg px-4 py-2 transition hover:border-[#bc7b1f]" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#965a1a]">{t('aadhaar_number')}</label>
                  <input type="text" required value={addCustomerData.aadhaar} onChange={e => setAddCustomerData({ ...addCustomerData, aadhaar: e.target.value })} maxLength="12" minLength="12" pattern="\d{12}" title="Must be exactly 12 digits" className="mt-1 w-full border border-[#d79e27] rounded-lg px-4 py-2 transition hover:border-[#bc7b1f]" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#965a1a]">{t('pan_number')}</label>
                  <input type="text" required value={addCustomerData.pan} onChange={e => setAddCustomerData({ ...addCustomerData, pan: e.target.value })} maxLength="10" minLength="10" pattern="[a-zA-Z0-9]{10}" title="Must be exactly 10 alphanumeric characters" className="mt-1 w-full border border-[#d79e27] rounded-lg px-4 py-2 transition hover:border-[#bc7b1f] uppercase" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#965a1a]">{t('voter_id')} (Optional)</label>
                  <input type="text" value={addCustomerData.voterId} onChange={e => setAddCustomerData({ ...addCustomerData, voterId: e.target.value })} className="mt-1 w-full border border-[#d79e27] rounded-lg px-4 py-2 transition hover:border-[#bc7b1f]" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#965a1a]">{t('marital_status')}</label>
                  <select required value={addCustomerData.maritalStatus} onChange={e => setAddCustomerData({ ...addCustomerData, maritalStatus: e.target.value })} className="mt-1 w-full border border-[#d79e27] rounded-lg px-4 py-2 transition hover:border-[#bc7b1f]">
                    <option value="Unmarried">{t('unmarried')}</option>
                    <option value="Married">{t('married')}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#965a1a]">{t('permanent_address')}</label>
                <textarea required value={addCustomerData.permanentAddress} onChange={e => setAddCustomerData({ ...addCustomerData, permanentAddress: e.target.value })} className="mt-1 w-full border border-[#d79e27] rounded-lg px-4 py-2 transition hover:border-[#bc7b1f]"></textarea>
              </div>

              <div className="grid grid-cols-1 gap-4 mb-4">
                <div>
                  <label className="block text-sm font-medium text-[#965a1a]">{t('set_initial_password')}</label>
                  <input type="text" required minLength="6" value={addCustomerData.password} onChange={e => setAddCustomerData({ ...addCustomerData, password: e.target.value })} placeholder="e.g. password123" className="mt-1 w-full border border-[#d79e27] rounded-lg px-4 py-2 transition hover:border-[#bc7b1f]" />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 border-t pt-6 mt-6">
                {[
                  { name: 'photo', label: `${t('passport_photo')} (Optional)` },
                  { name: 'aadhaarDoc', label: `${t('aadhaar_document')} (Optional)` },
                  { name: 'panDoc', label: `${t('pan_document')} (Optional)` },
                  { name: 'voterIdDoc', label: `${t('voter_document')} (Optional)` }
                ].map((docField) => (
                  <div key={docField.name} className="border-2 border-dashed border-[#d79e27] p-4 rounded-lg text-center hover:bg-[#fbf8eb] transition flex flex-col justify-between gap-3">
                    <label className="cursor-pointer block relative">
                      <span className="block text-sm font-bold text-[#965a1a] mb-1">{docField.label}</span>
                      <span className="block text-xs text-[#d79e27] mb-2">JPG, PNG (Max 150KB)</span>
                      <div className="bg-[#fbf8eb] text-[#bc7b1f] p-3 rounded mx-auto w-12 h-12 flex items-center justify-center mb-2">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
                      </div>
                      <input type="file" name={docField.name} onChange={handleAddCustomerFileChange} accept=".jpg,.jpeg,.png" className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" />
                      <span className="text-sm font-medium text-[#bc7b1f] break-all">
                        {addCustomerFiles[docField.name] ? addCustomerFiles[docField.name].name : 'Click to Upload'}
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setAdminScannerField({ name: docField.name, label: docField.label.replace(' (Optional)', '') })}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#d79e27] bg-white text-[#7b481c] text-xs font-semibold hover:bg-[#f5eecc] transition"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      Capture with Camera
                    </button>
                  </div>
                ))}
              </div>

              <DocumentScannerModal
                isOpen={!!adminScannerField}
                fieldName={adminScannerField?.name}
                fieldLabel={adminScannerField?.label}
                onClose={() => setAdminScannerField(null)}
                onCapture={(capturedFile) => {
                  if (adminScannerField?.name) {
                    setAddCustomerFiles((prev) => ({ ...prev, [adminScannerField.name]: capturedFile }));
                  }
                }}
              />

              {showFormScanModal && (
                <FormScanModal
                  isOpen={showFormScanModal}
                  onClose={() => setShowFormScanModal(false)}
                  onApplyFields={(extracted) => {
                    setAddCustomerData((prev) => ({ ...prev, ...extracted }));
                  }}
                />
              )}

              <button type="submit" disabled={loading} className="mt-4 bg-[#bc7b1f] text-white px-4 py-2 rounded hover:bg-emerald-700">
                {loading ? t('submitting') : t('register_new_customer')}
              </button>
            </form>
          </div>
        )}

        {/* WHATSAPP / SMS MESSAGE TEMPLATE MODAL */}
        {whatsappModal.isOpen && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fadeIn">
            <div className="bg-white rounded-2xl max-w-lg w-full max-h-[92vh] overflow-y-auto p-6 shadow-2xl border border-emerald-100 flex flex-col gap-4">
              <div className="flex justify-between items-center border-b pb-3">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-lg">
                    💬
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-[#7b481c]">
                      {whatsappModal.mode === 'pre_payment'
                        ? 'WhatsApp Payment Reminder & UPI QR'
                        : 'WhatsApp / SMS Notification'}
                    </h3>
                    <p className="text-xs text-gray-500">
                      {whatsappModal.mode === 'pre_payment'
                        ? 'Payment reminder with instant UPI link & scannable QR code'
                        : 'Auto-generated template ready to copy and send'}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setWhatsappModal(prev => ({ ...prev, isOpen: false, copied: false }))}
                  className="text-gray-400 hover:text-gray-700 p-1 rounded-lg hover:bg-gray-100 transition"
                  title="Close"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              {/* Customer Details Pill */}
              <div className="bg-[#fbf8eb] p-3 rounded-xl border border-[#e1b73e]/50 flex flex-wrap justify-between items-center text-sm gap-2">
                <div>
                  <span className="font-bold text-[#7b481c]">{whatsappModal.customerName}</span>
                  <span className="ml-2 text-xs text-[#965a1a] bg-[#f5eecc] px-2 py-0.5 rounded font-mono">ID: {whatsappModal.customerId}</span>
                </div>
                {whatsappModal.phone && (
                  <div className="text-xs font-semibold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
                    📱 {whatsappModal.phone}
                  </div>
                )}
              </div>

              {/* Pre-Payment Dynamic UPI QR Card (Matches SD-Ledger WhatsAppNudgeModal) */}
              {whatsappModal.mode === 'pre_payment' && !isValidUpiId(upiSettings.upiId) && (
                <div className="flex items-start justify-between gap-3 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold text-amber-900 block">No UPI ID Configured Yet</span>
                      <p className="text-amber-700 text-[11px] mt-0.5">
                        Configure your UPI ID in Settings to include 1-tap UPI link &amp; scannable QR code.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setWhatsappModal(prev => ({ ...prev, isOpen: false }));
                      setShowUpiSettingsModal(true);
                    }}
                    className="px-3 py-1 text-[11px] font-bold rounded-lg bg-amber-600 hover:bg-amber-700 text-white shrink-0 cursor-pointer"
                  >
                    Configure UPI
                  </button>
                </div>
              )}

              {whatsappModal.mode === 'pre_payment' && isValidUpiId(upiSettings.upiId) && whatsappModal.qrDataUrl && (
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      onClick={() => {
                        const a = document.createElement('a');
                        a.href = whatsappModal.qrDataUrl;
                        a.download = `UPI-QR-${whatsappModal.customerId}-${whatsappModal.qrAmount}.png`;
                        document.body.appendChild(a);
                        a.click();
                        document.body.removeChild(a);
                      }}
                      className="p-1.5 bg-white rounded-xl shadow-xs border border-gray-200 shrink-0 cursor-pointer hover:border-emerald-500 transition"
                      title="Click to download QR image"
                    >
                      <img
                        src={whatsappModal.qrDataUrl}
                        alt="UPI QR"
                        className="w-16 h-16 object-contain"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-[#673c1c]">Dynamic UPI QR</span>
                        <span className="text-[10px] font-semibold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-md border border-emerald-200 whitespace-nowrap">
                          {whatsappModal.qrAmount > 0 ? `Exact ₹${whatsappModal.qrAmount}` : 'Open Amount (₹0)'}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-gray-600 block mt-0.5 truncate">
                        {upiSettings.upiId}
                      </span>
                      <span className="text-[10px] text-gray-400 block mt-0.5">
                        Scan to pay or copy/save image
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 w-full sm:w-auto justify-end shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-gray-200">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const res = await fetch(whatsappModal.qrDataUrl);
                          const blob = await res.blob();
                          if (typeof window !== 'undefined' && 'ClipboardItem' in window) {
                            const item = new window.ClipboardItem({ 'image/png': blob });
                            await navigator.clipboard.write([item]);
                            setQrCopied(true);
                            setTimeout(() => setQrCopied(false), 3000);
                          } else {
                            alert('Image copy is not supported in this browser. Please click Save instead.');
                          }
                        } catch {
                          alert('Could not copy QR image automatically. Please click Save instead.');
                        }
                      }}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-gray-700 hover:border-emerald-500 hover:text-emerald-700 text-xs font-semibold transition cursor-pointer"
                      title="Copy QR image to clipboard (Ctrl+V into WhatsApp)"
                    >
                      {qrCopied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Copied!</span>
                        </>
                      ) : (
                        <>
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>Copy Image</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const a = document.createElement('a');
                        a.href = whatsappModal.qrDataUrl;
                        a.download = `UPI-QR-${whatsappModal.customerId}-${whatsappModal.qrAmount}.png`;
                        document.body.appendChild(a);
                        a.click();
                        document.body.removeChild(a);
                      }}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-gray-700 hover:border-emerald-500 hover:text-emerald-700 text-xs font-semibold transition cursor-pointer"
                      title="Download QR PNG"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Save</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Template Preview Box */}
              <div className="relative">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-bold text-[#bc7b1f] uppercase tracking-wider">
                    Message Template (swdo.in)
                  </label>
                  {whatsappModal.mode === 'pre_payment' && whatsappModal.prePaymentContext && (
                    <div className="flex items-center gap-3">
                      {isValidUpiId(upiSettings.upiId) && (
                        <label className="flex items-center gap-1.5 cursor-pointer text-[11px] font-medium text-gray-600 select-none">
                          <input
                            type="checkbox"
                            checked={whatsappModal.includeQrLink}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setWhatsappModal((prev) => ({
                                ...prev,
                                includeQrLink: checked,
                                messageText: buildPrePaymentReminderText({
                                  ...prev.prePaymentContext,
                                  includeQrLink: checked,
                                }),
                              }));
                            }}
                            className="rounded border-gray-300 text-emerald-600 w-3.5 h-3.5 cursor-pointer"
                          />
                          <span>Include QR preview link</span>
                        </label>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setWhatsappModal((prev) => ({
                            ...prev,
                            messageText: buildPrePaymentReminderText({
                              ...prev.prePaymentContext,
                              includeQrLink: prev.includeQrLink,
                            }),
                          }))
                        }
                        className="text-[11px] font-semibold text-emerald-700 hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset</span>
                      </button>
                    </div>
                  )}
                </div>
                <textarea
                  readOnly={whatsappModal.mode !== 'pre_payment'}
                  value={whatsappModal.messageText}
                  onChange={(e) => setWhatsappModal(prev => ({ ...prev, messageText: e.target.value }))}
                  rows={whatsappModal.mode === 'pre_payment' ? 10 : 9}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-sm font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 select-all resize-none shadow-inner"
                />
              </div>

              {/* Modal Actions */}
              <div className="flex flex-col sm:flex-row flex-wrap gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(whatsappModal.messageText);
                      setWhatsappModal(prev => ({ ...prev, copied: true }));
                      setTimeout(() => {
                        setWhatsappModal(prev => ({ ...prev, copied: false }));
                      }, 3000);
                    } catch {
                      alert('Failed to copy to clipboard automatically. Please select text to copy.');
                    }
                  }}
                  className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl font-bold transition shadow-md ${whatsappModal.copied
                    ? 'bg-emerald-700 text-white shadow-emerald-700/20'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/20'
                    }`}
                >
                  {whatsappModal.copied ? (
                    <>
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                        <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                      </svg>
                      Copied to Clipboard!
                    </>
                  ) : (
                    <>
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" />
                      </svg>
                      Copy Message
                    </>
                  )}
                </button>

                {whatsappModal.mode === 'pre_payment' && canShareQrFile && whatsappModal.qrDataUrl && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const res = await fetch(whatsappModal.qrDataUrl);
                        const blob = await res.blob();
                        const file = new File([blob], `UPI-QR-${whatsappModal.customerId}.png`, { type: 'image/png' });
                        await navigator.share({
                          files: [file],
                          text: whatsappModal.messageText,
                          title: `UPI Payment - ${whatsappModal.customerName}`,
                        });
                      } catch {
                        // user cancelled share
                      }
                    }}
                    className="flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl font-bold bg-teal-600 hover:bg-teal-700 text-white transition shadow-md"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>Share QR</span>
                  </button>
                )}

                {(() => {
                  const waPhone = formatWhatsAppPhone(whatsappModal.phone);
                  const waHref = waPhone
                    ? `https://wa.me/${waPhone}?text=${encodeURIComponent(whatsappModal.messageText)}`
                    : '';
                  return waHref ? (
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={async () => {
                        if (whatsappModal.mode === 'pre_payment' && whatsappModal.qrDataUrl) {
                          try {
                            const res = await fetch(whatsappModal.qrDataUrl);
                            const blob = await res.blob();
                            if (typeof window !== 'undefined' && 'ClipboardItem' in window) {
                              const item = new window.ClipboardItem({ 'image/png': blob });
                              await navigator.clipboard.write([item]);
                              setQrCopied(true);
                            }
                          } catch {
                            // non-blocking
                          }
                        }
                      }}
                      title={`Open WhatsApp chat with ${whatsappModal.phone}`}
                      className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl font-bold bg-[#25D366] hover:bg-[#1ebe57] text-white transition shadow-md"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M12.031 2c-5.516 0-9.969 4.453-9.969 9.969 0 1.766.469 3.484 1.344 5l-1.406 5.141 5.266-1.375c1.469.797 3.109 1.219 4.766 1.219 5.516 0 9.969-4.453 9.969-9.969S17.547 2 12.031 2zm5.813 14.125c-.25.703-1.438 1.344-2 1.422-.516.078-1.172.109-1.891-.125-.438-.141-1-.328-1.719-.641-3-1.297-4.969-4.328-5.125-4.531-.156-.203-1.234-1.641-1.234-3.125s.781-2.219 1.063-2.516c.281-.297.609-.375.813-.375.203 0 .406 0 .578.016.188 0 .438-.078.688.516.25.609.859 2.094.938 2.25.078.156.125.344.016.547-.109.203-.156.344-.313.516-.156.172-.328.391-.469.531-.156.156-.313.328-.141.641.172.313.781 1.281 1.672 2.078 1.156 1.031 2.125 1.344 2.438 1.5.313.156.484.125.672-.078.188-.203.781-.906.984-1.219.203-.313.406-.266.688-.156.281.109 1.781.844 2.094 1 .313.156.516.234.594.359.078.125.078.734-.172 1.438z" />
                      </svg>
                      Send WhatsApp
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled
                      title="Customer WhatsApp number not available"
                      className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl font-bold bg-gray-200 text-gray-400 cursor-not-allowed"
                    >
                      No WhatsApp #
                    </button>
                  );
                })()}

                <button
                  type="button"
                  onClick={() => setWhatsappModal(prev => ({ ...prev, isOpen: false, copied: false }))}
                  className="bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold py-2.5 px-5 rounded-xl transition"
                >
                  Close / Go Back
                </button>
              </div>
            </div>
          </div>
        )}

        {showUpiSettingsModal && (
          <UpiSettingsModal
            isOpen={showUpiSettingsModal}
            initialSettings={upiSettings}
            onClose={() => setShowUpiSettingsModal(false)}
            onSaveSuccess={(saved) => setUpiSettings(saved)}
          />
        )}

      </div>
    );
  };

  export default AdminDashboard;