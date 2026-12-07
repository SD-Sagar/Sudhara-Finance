/**
 * Runs client-side OCR on a scanned/photographed Customer Registration Form
 * and extracts structured fields to autofill the Admin Add Customer form.
 */
export const parseFilledCustomerForm = async (imageFile) => {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng');

  try {
    const {
      data: { text },
    } = await worker.recognize(imageFile);

    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const fullText = lines.join('\n');
    const extracted = {};

    // Helper: get value on same line after label or on the next line
    const extractAfterLabel = (labelRegex) => {
      for (let i = 0; i < lines.length; i++) {
        const match = lines[i].match(labelRegex);
        if (match) {
          const rest = lines[i].slice(match.index + match[0].length).replace(/^[:\s\-*]+/, '').trim();
          if (rest && rest.length > 1) return rest;
          if (lines[i + 1]) return lines[i + 1].trim();
        }
      }
      return '';
    };

    // 1. Name
    const nameVal = extractAfterLabel(/full\s*name\s*\*?/i);
    if (nameVal && !/email|marital/i.test(nameVal)) {
      extracted.name = nameVal;
    }

    // 2. Email
    const emailMatch = fullText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    if (emailMatch) {
      extracted.email = emailMatch[0].toLowerCase();
    }

    // 3. Marital Status
    if (/\bunmarried\b/i.test(fullText)) {
      extracted.maritalStatus = 'Unmarried';
    } else if (/\bmarried\b/i.test(fullText)) {
      extracted.maritalStatus = 'Married';
    }

    // 4. Aadhaar (12 digits, optionally space-separated)
    const aadhaarMatch = fullText.match(/\b(\d{4}\s?\d{4}\s?\d{4})\b/);
    if (aadhaarMatch) {
      extracted.aadhaar = aadhaarMatch[1].replace(/\s+/g, '');
    }

    // 5. PAN (10 chars: 5 letters, 4 digits, 1 letter)
    const panMatch = fullText.match(/\b([A-Z]{5}\d{4}[A-Z])\b/i);
    if (panMatch) {
      extracted.pan = panMatch[1].toUpperCase();
    }

    // 6. Mobile & WhatsApp (10-digit Indian numbers)
    const phoneMatches = fullText.match(/\b[6-9]\d{9}\b/g) || [];
    const uniquePhones = [...new Set(phoneMatches)];
    if (uniquePhones[0]) extracted.mobileNumber = uniquePhones[0];
    if (uniquePhones[1]) {
      extracted.whatsappNumber = uniquePhones[1];
    } else if (uniquePhones[0]) {
      extracted.whatsappNumber = uniquePhones[0];
    }

    // 7. Voter ID
    const voterVal = extractAfterLabel(/voter\s*id\s*(\(optional\))?/i);
    if (voterVal && !/account\s*status|cibil|permanent/i.test(voterVal)) {
      extracted.voterId = voterVal.split(/\s+/)[0];
    }

    // 8. Permanent Address
    const addrVal = extractAfterLabel(/permanent\s*address\s*\*?/i);
    if (addrVal && !/kyc\s*document/i.test(addrVal)) {
      extracted.permanentAddress = addrVal;
    }

    return extracted;
  } finally {
    await worker.terminate();
  }
};
