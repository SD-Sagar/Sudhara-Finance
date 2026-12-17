import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../contexts/LanguageContext';
import TermsContentEn from '../components/TermsContentEn';
import TermsContentBn from '../components/TermsContentBn';
import TermsImportantNotice from '../components/TermsImportantNotice';

const Terms = () => {
  const { language, t } = useLanguage();
  const navigate = useNavigate();
  
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 mb-24">
      <div className="bg-[#fbf8eb] rounded-xl shadow-lg border border-[#e1b73e] p-6 md:p-10">
        <h1 className="text-3xl md:text-4xl font-bold text-[#673c1c] mb-6 border-b-2 border-[#bc7b1f] pb-4">
          {t('terms_and_conditions')}
        </h1>

        <div className="prose prose-amber max-w-none text-[#965a1a]">
          {language === 'bn' ? <TermsContentBn /> : <TermsContentEn />}

          <hr className="my-8 border-[#bc7b1f]" />
          <TermsImportantNotice />

          <h2 className="text-2xl font-bold text-[#7b481c] mt-12 mb-4">{t('contact_information')}</h2>
          <p className="mb-4 text-lg">
            {language === 'bn' ? (
              <>
                এই শর্তাবলী সংক্রান্ত যেকোনো প্রশ্ন বা উদ্বেগের জন্য, অনুগ্রহ করে আমাদের সাথে যোগাযোগ করুন:<br /><br />
                <strong>সুধারা মহিলা উন্নয়ন সংস্থা</strong><br />
                রানাঘাট, নদীয়া, রামনগর মিলন বাগান স্কুল পাড়া<br />
                ফোন: 7029368862 / 9046377730
              </>
            ) : (
              <>
                For any queries or concerns regarding these Terms, please contact us at:<br /><br />
                <strong>Shudhara Women Development Organization</strong><br />
                Ranaghat, Nadia, Ramnagar Milan Bagan school para<br />
                Phone: 7029368862 / 9046377730
              </>
            )}
          </p>

        </div>
      </div>
      
      {/* Fixed Footer Button */}
      <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-[#e1b73e] p-4 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.1)] z-50 flex justify-center">
        <button 
          onClick={() => navigate(-1)} 
          className="bg-[#bc7b1f] text-white px-8 py-3 rounded-lg font-bold text-lg shadow-md hover:bg-[#965a1a] hover:shadow-lg transition-all"
        >
          {t('go_back')}
        </button>
      </div>
    </div>
  );
};

export default Terms;
