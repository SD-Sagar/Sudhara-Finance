/**
 * Preprocesses a photographed/uploaded form image for better OCR readability:
 * - Auto-orients via createImageBitmap when supported
 * - Scales to an optimal width (~1800px) for Tesseract
 * - Converts to high-contrast grayscale so warm/cream paper tones fade to white and ink stands out
 */
const preprocessImageForOcr = async (imageInput) => {
  let width;
  let height;
  let drawSource = null;
  let objectUrl = null;

  try {
    if (typeof createImageBitmap === 'function' && imageInput instanceof Blob) {
      drawSource = await createImageBitmap(imageInput, { imageOrientation: 'from-image' });
      width = drawSource.width;
      height = drawSource.height;
    } else {
      const src = imageInput instanceof Blob ? (objectUrl = URL.createObjectURL(imageInput)) : imageInput;
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = src;
      });
      drawSource = img;
      width = img.naturalWidth || img.width;
      height = img.naturalHeight || img.height;
    }

    // Target width around 1800px (upscale small images, cap huge camera photos at 2000px)
    const targetMaxWidth = 1800;
    const scale = width > 0 ? Math.min(2.5, Math.max(1, targetMaxWidth / width), 2000 / width) : 1;
    const outW = Math.max(1, Math.round(width * scale));
    const outH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(drawSource, 0, 0, outW, outH);

    // Grayscale + percentile contrast stretching
    const imgData = ctx.getImageData(0, 0, outW, outH);
    const data = imgData.data;
    const grays = new Uint8Array(outW * outH);
    const hist = new Uint32Array(256);

    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      const gray = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
      grays[p] = gray;
      hist[gray]++;
    }

    const totalPixels = grays.length;
    let low = 0;
    let high = 255;
    let cum = 0;
    for (let v = 0; v < 256; v++) {
      cum += hist[v];
      if (cum >= totalPixels * 0.02) {
        low = v;
        break;
      }
    }
    cum = 0;
    for (let v = 255; v >= 0; v--) {
      cum += hist[v];
      if (cum >= totalPixels * 0.05) {
        high = v;
        break;
      }
    }

    const range = Math.max(20, high - low);
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      let norm = ((grays[p] - low) * 255) / range;
      norm = Math.max(0, Math.min(255, norm));
      // Mild S-curve push: brighten paper (>165) toward white, darken ink (<120)
      if (norm > 175) {
        norm = Math.min(255, norm + (norm - 175) * 0.65);
      } else if (norm < 125) {
        norm = Math.max(0, norm * 0.72);
      }
      const val = Math.round(norm);
      data[i] = val;
      data[i + 1] = val;
      data[i + 2] = val;
      data[i + 3] = 255;
    }

    ctx.putImageData(imgData, 0, 0);
    return await new Promise((resolve) => {
      canvas.toBlob((blob) => resolve(blob || canvas.toDataURL('image/png')), 'image/png');
    });
  } finally {
    if (drawSource && typeof drawSource.close === 'function') {
      drawSource.close();
    }
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
};

const LABEL_NOISE_REGEX = /^(full\s*name|email\s*address|marital\s*status|mobile\s*number|whatsapp\s*number|aadhaar\s*number|pan\s*number|voter\s*id|permanent\s*address|account\s*status|cibil|paste\s*passport|size\s*photo|shudhara|customer\s*registration|kyc\s*document|declaration|official\s*stamp|applicant|date|customer\s*id|tip:|write\s*in\s*capital)/i;

const cleanLineArtifacts = (str) =>
  String(str || '')
    .replace(/[|_—=~`[\]{}]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const normalizeDigitConfusions = (str) =>
  String(str || '')
    .replace(/[OoQD]/g, '0')
    .replace(/[Il|!]/g, '1')
    .replace(/[Zz]/g, '2')
    .replace(/[Ss]/g, '5')
    .replace(/[Bb]/g, '8');

const extractFieldsFromText = (rawText) => {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => cleanLineArtifacts(l))
    .filter(Boolean);

  const fullText = lines.join('\n');
  const extracted = {};

  const getCandidateAfterLabel = (labelRegex, maxNextLines = 2) => {
    for (let i = 0; i < lines.length; i++) {
      const match = lines[i].match(labelRegex);
      if (!match) continue;

      const rest = lines[i]
        .slice(match.index + match[0].length)
        .replace(/^[:\s\-*/()]+/, '')
        .trim();

      if (rest && rest.length > 1 && !LABEL_NOISE_REGEX.test(rest)) {
        return rest;
      }

      for (let offset = 1; offset <= maxNextLines && i + offset < lines.length; offset++) {
        const nextLine = lines[i + offset];
        if (!nextLine) continue;
        if (LABEL_NOISE_REGEX.test(nextLine)) break;
        return nextLine;
      }
    }
    return '';
  };

  // 1. Name (only keep if it looks like a real person name and not form text)
  const nameCandidate = getCandidateAfterLabel(/full\s*name\s*\*?/i, 2)
    .replace(/[^a-zA-Z.\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (
    nameCandidate &&
    /[a-zA-Z]{2,}/.test(nameCandidate) &&
    !/(email|marital|paste|passport|size\s*photo|shudhara|registration|capital\s*letters)/i.test(nameCandidate)
  ) {
    extracted.name = nameCandidate;
  }

  // 2. Email
  const emailMatches = fullText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [];
  const validEmail = emailMatches.find((e) => !/swdo\.in$/i.test(e));
  if (validEmail) {
    extracted.email = validEmail.toLowerCase();
  }

  // 3. Marital Status (ignore printed hint line containing both options)
  for (const line of lines) {
    const hasBothHints = /\bunmarried\b/i.test(line) && /\bmarried\b/i.test(line);
    if (hasBothHints) continue;
    if (/\bunmarried\b/i.test(line)) {
      extracted.maritalStatus = 'Unmarried';
      break;
    }
    if (/\bmarried\b/i.test(line)) {
      extracted.maritalStatus = 'Married';
      break;
    }
  }

  // 4. Aadhaar (12 digits, optionally spaced/hyphenated, tolerate minor digit OCR confusion)
  const aadhaarRegex = /\b([0-9OIlSB]{4}[\s-]?[0-9OIlSB]{4}[\s-]?[0-9OIlSB]{4})\b/g;
  let aadhaarMatch;
  while ((aadhaarMatch = aadhaarRegex.exec(fullText)) !== null) {
    const rawChunk = aadhaarMatch[1];
    const realDigitsCount = (rawChunk.match(/\d/g) || []).length;
    if (realDigitsCount < 8) continue; // avoid converting normal English words
    const normalized = normalizeDigitConfusions(rawChunk).replace(/\D/g, '');
    if (/^\d{12}$/.test(normalized)) {
      extracted.aadhaar = normalized;
      break;
    }
  }

  // 5. PAN (10 chars: 5 letters + 4 digits + 1 letter)
  const panDirect = fullText.match(/\b([A-Z]{5}\d{4}[A-Z])\b/i);
  if (panDirect) {
    extracted.pan = panDirect[1].toUpperCase();
  } else {
    const panCandidate = getCandidateAfterLabel(/pan\s*(?:number|no\.?)?\s*\*?/i, 2);
    const token = panCandidate.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    if (token.length === 10) {
      const letters1 = token.slice(0, 5).replace(/0/g, 'O').replace(/1/g, 'I').replace(/5/g, 'S').replace(/8/g, 'B');
      const digits4 = normalizeDigitConfusions(token.slice(5, 9));
      const letterLast = token.slice(9).replace(/0/g, 'O').replace(/1/g, 'I').replace(/5/g, 'S').replace(/8/g, 'B');
      const repaired = `${letters1}${digits4}${letterLast}`;
      if (/^[A-Z]{5}\d{4}[A-Z]$/.test(repaired)) {
        extracted.pan = repaired;
      }
    }
  }

  // 6. Mobile & WhatsApp (10-digit Indian numbers, supporting spaces/dashes/+91)
  const extractPhoneFromText = (str) => {
    const matches = String(str || '').match(/(?:\+?91[\s-]?)?([6-9](?:[\s-]?\d){9})\b/g) || [];
    const cleaned = matches
      .map((m) => m.replace(/\D/g, '').slice(-10))
      .filter((d) => /^[6-9]\d{9}$/.test(d));
    return [...new Set(cleaned)];
  };

  const mobileLineVal = getCandidateAfterLabel(/mobile\s*(?:number|no\.?)?\s*\*?/i, 2);
  const whatsappLineVal = getCandidateAfterLabel(/whatsapp\s*(?:number|no\.?)?\s*\*?/i, 2);
  const mobilePhones = extractPhoneFromText(mobileLineVal);
  const whatsappPhones = extractPhoneFromText(whatsappLineVal);

  if (mobilePhones[0]) extracted.mobileNumber = mobilePhones[0];
  if (whatsappPhones[0]) extracted.whatsappNumber = whatsappPhones[0];

  // Fallback to all unique 10-digit phones in document if labels were missed
  if (!extracted.mobileNumber && !extracted.whatsappNumber) {
    const allPhones = extractPhoneFromText(fullText);
    if (allPhones[0]) extracted.mobileNumber = allPhones[0];
    if (allPhones[1]) extracted.whatsappNumber = allPhones[1];
  } else if (extracted.mobileNumber && !extracted.whatsappNumber) {
    const allPhones = extractPhoneFromText(fullText);
    const second = allPhones.find((p) => p !== extracted.mobileNumber);
    if (second) extracted.whatsappNumber = second;
  } else if (!extracted.mobileNumber && extracted.whatsappNumber) {
    const allPhones = extractPhoneFromText(fullText);
    const other = allPhones.find((p) => p !== extracted.whatsappNumber);
    if (other) extracted.mobileNumber = other;
  }

  // 7. Voter ID (alphanumeric, at least 6 chars and contains a digit)
  const voterVal = getCandidateAfterLabel(/voter\s*id\s*(\(optional\))?/i, 2);
  const voterToken = voterVal
    .split(/\s+/)
    .map((tok) => tok.replace(/[^a-zA-Z0-9/-]/g, ''))
    .find(
      (tok) =>
        tok.length >= 6 &&
        tok.length <= 16 &&
        /\d/.test(tok) &&
        !/^(optional|account|status|cibil|permanent)/i.test(tok)
    );
  if (voterToken) {
    extracted.voterId = voterToken.toUpperCase();
  }

  // 8. Permanent Address (collect up to 2 lines after Permanent Address label)
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(/permanent\s*address\s*\*?/i);
    if (!match) continue;
    const addrParts = [];
    const sameLine = lines[i]
      .slice(match.index + match[0].length)
      .replace(/^[:\s\-*]+/, '')
      .trim();
    if (sameLine && !LABEL_NOISE_REGEX.test(sameLine)) {
      addrParts.push(sameLine);
    }
    for (let j = i + 1; j < lines.length && addrParts.length < 2; j++) {
      if (LABEL_NOISE_REGEX.test(lines[j])) break;
      addrParts.push(lines[j]);
    }
    const combinedAddr = addrParts.join(', ').trim();
    if (combinedAddr.length >= 4 && /[a-zA-Z0-9]{3,}/.test(combinedAddr)) {
      extracted.permanentAddress = combinedAddr;
    }
    break;
  }

  return { extracted, rawText: fullText };
};

/**
 * Runs client-side OCR on a scanned/photographed Customer Registration Form
 * and extracts only the readable text fields (leaving unreadable fields untouched/blank).
 */
export const parseFilledCustomerForm = async (imageInput, onProgress) => {
  if (typeof onProgress === 'function') onProgress(5, 'Enhancing image contrast...');
  const processedBlob = await preprocessImageForOcr(imageInput);

  if (typeof onProgress === 'function') onProgress(15, 'Loading OCR engine...');
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng', 1, {
    logger: (m) => {
      if (typeof onProgress === 'function' && m.status === 'recognizing text') {
        const pct = Math.min(95, 25 + Math.round((m.progress || 0) * 70));
        onProgress(pct, 'Reading form text...');
      }
    },
  });

  try {
    const pass1 = await worker.recognize(processedBlob);
    let { extracted, rawText } = extractFieldsFromText(pass1?.data?.text || '');

    // If very few fields were found, try sparse-text segmentation mode (PSM 11) for handwritten boxes
    if (Object.keys(extracted).length < 3) {
      if (typeof onProgress === 'function') onProgress(85, 'Running deep scan pass...');
      await worker.setParameters({ tessedit_pageseg_mode: '11' });
      const pass2 = await worker.recognize(processedBlob);
      const result2 = extractFieldsFromText(pass2?.data?.text || '');
      extracted = { ...result2.extracted, ...extracted };
      if (!rawText && result2.rawText) {
        rawText = result2.rawText;
      } else if (result2.rawText && result2.rawText.length > rawText.length) {
        rawText = `${rawText}\n---\n${result2.rawText}`.trim();
      }
    }

    if (typeof onProgress === 'function') onProgress(100, 'Done');
    return { extracted, rawText };
  } finally {
    await worker.terminate();
  }
};
