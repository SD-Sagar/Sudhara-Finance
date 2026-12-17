import React from 'react';
import { useLanguage } from '../contexts/LanguageContext';

const TermsImportantNotice = () => {
  const { language, t } = useLanguage();

  return (
    <div className="mt-6">
      <h2 className="text-2xl md:text-3xl font-bold text-[#673c1c] mt-6 mb-4 text-center">
        {t('important_notice')}
      </h2>

      {language === 'bn' ? (
        <>
          <p className="mb-4">
            ঋণ গ্রহণ করার আগে অনুগ্রহ করে সমস্ত ঋণের শর্তাবলী ও নথিপত্র সাবধানে পড়ুন। ঋণের পরিমাণ, সুদের হার, কিস্তির সময়সূচী, নির্ধারিত তারিখ, বিলম্ব জরিমানা (প্রতি ওভারডিউ সাইকেলে ₹10) এবং অভ্যন্তরীণ CIBIL স্কোরের নিয়মাবলী আপনি স্পষ্টভাবে বুঝেছেন তা নিশ্চিত করুন। মিথ্যা তথ্য দেবেন না বা বিদ্যমান ঋণ গোপন করবেন না।
          </p>
          <p className="mb-4">
            সংস্থার ওয়েবসাইটে নিবন্ধন করলেই ঋণ অনুমোদনের নিশ্চয়তা তৈরি হয় না। সংস্থা সমস্ত কেওয়াইসি (KYC) ও তথ্য যাচাই সম্পন্ন করার পরেই ঋণের আবেদন বিবেচনা করে।
          </p>
          <p className="mb-4">
            এই ওয়েবসাইটটি গ্রাহক যোগাযোগ, আবেদন পরিচালনা, ঋণের খতিয়ান, কিস্তি ট্র্যাকিং এবং পেমেন্ট সহায়তার জন্য একটি ডিজিটাল প্ল্যাটফর্ম। এটি নিজে ব্যাঙ্ক বা ওয়ালেট হিসেবে কাজ করে না বা গ্রাহকের তহবিল ধারণ করে না। গ্রাহক পোর্টাল এবং হোয়াটসঅ্যাপ রিমাইন্ডারে প্রদর্শিত অফিসিয়াল UPI QR কোড বা সরাসরি UPI লিংকের মাধ্যমে গ্রাহক নিজস্ব UPI অ্যাপ ব্যবহার করে সংস্থাকে অর্থপ্রদান করতে পারেন।
          </p>
          <p className="mb-4 font-semibold text-[#7b481c]">
            অনলাইন / UPI QR-এর মাধ্যমে কোনো অর্থপ্রদান করার পর, গ্রাহককে অবশ্যই কল বা হোয়াটসঅ্যাপের মাধ্যমে কর্তৃপক্ষকে জানাতে হবে যে তিনি অনলাইন QR-এর মাধ্যমে পেমেন্ট করেছেন এবং প্রয়োজনে অ্যাডমিনকে পেমেন্টের রসিদ বা লেনদেনের প্রমাণ দেখাতে হবে। এছাড়া পোর্টালের ইউআই (UI)-তে অনলাইন পেমেন্ট নিশ্চিত করার জন্য কোনো চেকবক্স বা প্রদত্ত ফিল্ড থাকলে, পেমেন্টের পর গ্রাহককে তা পূরণ করতে হবে। অ্যাডমিন অর্থপ্রাপ্তি যাচাই করে PAID হিসেবে চিহ্নিত করার পরেই কিস্তি পরিশোধিত বলে গণ্য হবে।
          </p>
          <p className="mb-4">
            সংস্থায় জমা দেওয়া সমস্ত ব্যক্তিগত তথ্য ও নথিপত্র আপনার নিজস্ব, সঠিক এবং বৈধ হওয়া বাধ্যতামূলক। যেকোনো প্রশ্ন থাকলে ঋণ গ্রহণের আগে সংস্থার সাথে যোগাযোগ করুন।
          </p>
          <p className="mb-4">
            নিবন্ধন বা ঋণের আবেদন এগিয়ে নিয়ে যাওয়ার মাধ্যমে আবেদনকারী নিশ্চিত করছেন যে তিনি এই সমস্ত শর্তাবলী পড়েছেন, বুঝেছেন এবং মেনে নিতে সম্মত হয়েছেন।
          </p>
        </>
      ) : (
        <>
          <p className="mb-4">
            Please read all terms and loan details carefully before registering or accepting a loan. Ensure you understand the loan amount, interest, repayment schedule, due dates, late-payment fines (₹10 per overdue cycle), and internal CIBIL score rules. Do not provide false information or conceal existing obligations.
          </p>
          <p className="mb-4">
            Registration on the Organization's website does not guarantee loan approval. A loan application is considered only after the Organization completes its verification and approval process.
          </p>
          <p className="mb-4">
            This website serves as a digital platform for registration, loan applications, ledger tracking, and payment assistance. It does not operate as a bank or hold customer funds, but provides Organization-configured UPI QR codes and direct UPI payment links (in the Customer Portal and WhatsApp reminders) so customers can initiate payments using their own UPI app.
          </p>
          <p className="mb-4 font-semibold text-[#7b481c]">
            After making any online / UPI QR payment, it is mandatory to inform the authority by phone call or WhatsApp that payment was made via online QR, and the Admin may request the payment receipt or transaction details for verification. Where an online-payment confirmation checkbox or given field is provided in the Customer Portal UI, the customer must complete that given field after paying. An installment is treated as PAID only after the Admin verifies receipt of funds and updates the ledger.
          </p>
          <p className="mb-4">
            Please ensure all personal information and KYC documents submitted are accurate and belong to you. For any queries, contact the Organization before accepting any loan agreement.
          </p>
          <p className="mb-4">
            By proceeding with registration or a loan application, the applicant confirms that they have read, understood, and agreed to these Terms & Conditions.
          </p>
        </>
      )}
    </div>
  );
};

export default TermsImportantNotice;
