/**
 * Generates a well-structured, company-stamped Customer Registration & KYC Form PDF.
 * - When `customer` is provided, populates all text fields and renders ONLY the customer's
 *   passport photo (if available), leaving the other 3 document picture boxes empty for manual attachment.
 * - When `customer` is null, generates a blank form for offline/manual filling.
 */

const fetchImageAsBase64 = async (url) => {
  if (!url) return null;
  try {
    const response = await fetch(url, { mode: 'cors' });
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
};

export const generateCustomerFormPDF = async (customer = null, getLogoBase64) => {
  const { default: jsPDF } = await import('jspdf');
  const doc = new jsPDF('p', 'mm', 'a4');
  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
  const margin = 14;

  // 1. Logo & Center Watermark
  const logoData = getLogoBase64 ? await getLogoBase64() : null;
  if (logoData) {
    doc.addImage(logoData, 'PNG', margin, 10, 18, 18);
    doc.setGState(new doc.GState({ opacity: 0.08 }));
    doc.addImage(logoData, 'PNG', 55, 95, 100, 100);
    doc.setGState(new doc.GState({ opacity: 1 }));
  }

  // 2. Company Header
  doc.setFontSize(17);
  doc.setFont(undefined, 'bold');
  doc.setTextColor(103, 60, 28); // #673c1c
  doc.text('SHUDHARA WOMEN DEVELOPMENT ORGANIZATION', 36, 17);

  doc.setFontSize(10);
  doc.setFont(undefined, 'normal');
  doc.setTextColor(150, 90, 26); // #965a1a
  doc.text('Customer Registration & KYC Application Form  |  www.swdo.in', 36, 23);

  doc.setDrawColor(188, 123, 31); // #bc7b1f
  doc.setLineWidth(0.7);
  doc.line(margin, 31, pageWidth - margin, 31);

  // Form Meta Row
  doc.setFontSize(9);
  doc.setTextColor(80, 80, 80);
  const formDate = customer?.createdAt
    ? new Date(customer.createdAt).toLocaleDateString('en-GB')
    : '____ / ____ / ________';
  doc.text(`Customer ID: ${customer?.customerId || '__________________'}`, margin, 37);
  doc.text(`Date: ${formDate}`, pageWidth - margin - 45, 37);
  if (!customer) {
    doc.setFontSize(7.5);
    doc.setTextColor(130, 95, 45);
    doc.text('Tip: Write in CAPITAL LETTERS with dark pen. Capture from Full Name to Permanent Address for Auto-Fill.', margin, 41.5);
  }

  // 3. Passport Photo Box (Top Right below header)
  const photoBoxX = pageWidth - margin - 36;
  const photoBoxY = 41;
  const photoBoxW = 36;
  const photoBoxH = 44;

  doc.setDrawColor(150, 90, 26);
  doc.setLineWidth(0.4);
  doc.rect(photoBoxX, photoBoxY, photoBoxW, photoBoxH);

  let photoRendered = false;
  if (customer?.photoUrl) {
    const photoBase64 = await fetchImageAsBase64(customer.photoUrl);
    if (photoBase64) {
      try {
        const format = photoBase64.includes('image/png') ? 'PNG' : 'JPEG';
        doc.addImage(photoBase64, format, photoBoxX + 1, photoBoxY + 1, photoBoxW - 2, photoBoxH - 2);
        photoRendered = true;
      } catch {
        photoRendered = false;
      }
    }
  }

  if (!photoRendered) {
    doc.setFontSize(8);
    doc.setTextColor(130, 130, 130);
    doc.text('Paste Passport', photoBoxX + 18, photoBoxY + 20, { align: 'center' });
    doc.text('Size Photo', photoBoxX + 18, photoBoxY + 25, { align: 'center' });
  }

  // 4. Customer Details Section (Left of Photo Box for top rows, then full width)
  const isBlank = !customer;
  const drawField = (label, value, x, y, width) => {
    doc.setFontSize(8.5);
    doc.setFont(undefined, 'bold');
    doc.setTextColor(103, 60, 28);
    doc.text(label, x, y);

    if (isBlank) {
      // Open underline style prevents closed box borders from interfering with OCR
      doc.setDrawColor(190, 175, 150);
      doc.setLineWidth(0.35);
      doc.line(x, y + 9, x + width, y + 9);
    } else {
      doc.setDrawColor(200, 180, 150);
      doc.setLineWidth(0.3);
      doc.rect(x, y + 1.5, width, 7.5);
    }

    doc.setFontSize(9.5);
    doc.setFont(undefined, 'normal');
    doc.setTextColor(20, 20, 20);
    if (value) {
      doc.text(String(value), x + 2.5, y + 6.5);
    }
  };

  let y = 46;
  const leftColW = pageWidth - margin * 2 - photoBoxW - 6; // ~140mm

  drawField('Full Name *', customer?.name || '', margin, y, leftColW);
  y += 14.5;
  drawField('Email Address', customer?.email || '', margin, y, leftColW);
  y += 14.5;
  drawField(
    isBlank ? 'Marital Status * (Married / Unmarried)' : 'Marital Status *',
    customer?.maritalStatus || '',
    margin,
    y,
    leftColW
  );
  y += 16;

  // Full-width 2-column grid
  const halfW = (pageWidth - margin * 2 - 8) / 2;
  const col2X = margin + halfW + 8;

  drawField('Mobile Number *', customer?.mobileNumber || '', margin, y, halfW);
  drawField('WhatsApp Number *', customer?.whatsappNumber || '', col2X, y, halfW);
  y += 14.5;

  drawField('Aadhaar Number *', customer?.aadhaar || '', margin, y, halfW);
  drawField('PAN Number *', customer?.pan ? customer.pan.toUpperCase() : '', col2X, y, halfW);
  y += 14.5;

  drawField('Voter ID (Optional)', customer?.voterId || '', margin, y, halfW);
  if (!isBlank) {
    drawField(
      'Account Status / CIBIL',
      `${customer.status || 'ACTIVE'}  |  CIBIL: ${customer.cibilScore ?? 600}`,
      col2X,
      y,
      halfW
    );
  }
  y += 14.5;

  // Permanent Address (Multi-line box)
  doc.setFontSize(8.5);
  doc.setFont(undefined, 'bold');
  doc.setTextColor(103, 60, 28);
  doc.text('Permanent Address *', margin, y);
  if (isBlank) {
    doc.setDrawColor(190, 175, 150);
    doc.setLineWidth(0.35);
    doc.line(margin, y + 8.5, pageWidth - margin, y + 8.5);
    doc.line(margin, y + 16, pageWidth - margin, y + 16);
  } else {
    doc.setDrawColor(200, 180, 150);
    doc.setLineWidth(0.3);
    doc.rect(margin, y + 1.5, pageWidth - margin * 2, 16);
  }
  if (customer?.permanentAddress) {
    doc.setFontSize(9.5);
    doc.setFont(undefined, 'normal');
    doc.setTextColor(20, 20, 20);
    const addrLines = doc.splitTextToSize(customer.permanentAddress, pageWidth - margin * 2 - 5);
    doc.text(addrLines.slice(0, 2), margin + 2.5, y + 7);
  }
  y += 23;

  // 5. Remaining 3 Document Picture Fields (Always Empty for Manual Attachment)
  doc.setFontSize(9.5);
  doc.setFont(undefined, 'bold');
  doc.setTextColor(103, 60, 28);
  doc.text('KYC Document Attachments (For Office / Manual Use)', margin, y);
  y += 4;

  const docBoxW = (pageWidth - margin * 2 - 8) / 3;
  const docBoxH = 38;
  const docLabels = ['Aadhaar Card Copy', 'PAN Card Copy', 'Voter ID / Other Doc'];

  docLabels.forEach((docLabel, idx) => {
    const bx = margin + idx * (docBoxW + 4);
    doc.setDrawColor(180, 160, 130);
    doc.setLineWidth(0.35);
    doc.rect(bx, y, docBoxW, docBoxH);

    doc.setFontSize(8);
    doc.setFont(undefined, 'bold');
    doc.setTextColor(103, 60, 28);
    doc.text(docLabel, bx + docBoxW / 2, y + 6, { align: 'center' });

    doc.setFont(undefined, 'normal');
    doc.setTextColor(140, 140, 140);
    doc.text('(Attach / Paste Manually)', bx + docBoxW / 2, y + 22, { align: 'center' });
  });

  y += docBoxH + 10;

  // 6. Declaration & Company Stamp / Signatures
  doc.setFontSize(8);
  doc.setFont(undefined, 'normal');
  doc.setTextColor(70, 70, 70);
  doc.text(
    'Declaration: I hereby declare that the information furnished above is true and correct to the best of my knowledge.',
    margin,
    y
  );

  const sigY = y + 22;
  doc.setDrawColor(120, 120, 120);
  doc.setLineWidth(0.3);
  doc.line(margin, sigY, margin + 55, sigY);
  doc.setFontSize(8.5);
  doc.setTextColor(80, 80, 80);
  doc.text('Applicant / Customer Signature', margin, sigY + 5);

  // Company Stamp Box (Bottom Right)
  const stampX = pageWidth - margin - 62;
  const stampY = y + 6;
  doc.setDrawColor(103, 60, 28);
  doc.setLineWidth(0.6);
  doc.rect(stampX, stampY, 62, 22);
  doc.setFontSize(7.5);
  doc.setFont(undefined, 'bold');
  doc.setTextColor(103, 60, 28);
  doc.text('SHUDHARA WOMEN DEV. ORG.', stampX + 31, stampY + 6, { align: 'center' });
  doc.setFont(undefined, 'normal');
  doc.setTextColor(150, 90, 26);
  doc.text('OFFICIAL STAMP & AUTHORIZED SIGN', stampX + 31, stampY + 18, { align: 'center' });

  const fileName = customer?.customerId
    ? `Customer_Form_${customer.customerId}.pdf`
    : 'Blank_Customer_Registration_Form.pdf';
  doc.save(fileName);
};
