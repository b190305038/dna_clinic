import { useDB } from '@/store/db';

const BN: Record<string, string> = {
  Dashboard: 'ড্যাশবোর্ড',
  Appointments: 'অ্যাপয়েন্টমেন্ট',
  Queue: 'সিরিয়াল / কিউ',
  Patients: 'রোগী',
  'Follow-up recall': 'ফলো-আপ রিকল',
  Prescriptions: 'প্রেসক্রিপশন',
  'Clinical library': 'ক্লিনিক্যাল লাইব্রেরি',
  Templates: 'টেমপ্লেট',
  Documents: 'ডকুমেন্ট ও সনদ',
  Billing: 'বিলিং',
  Reports: 'রিপোর্ট',
  Messages: 'বার্তা',
  'Team & chambers': 'টিম ও চেম্বার',
  'Team, clinic & departments': 'টিম, ক্লিনিক ও বিভাগ',
  Settings: 'সেটিংস',
  'Audit log': 'অডিট লগ',
  'New prescription': 'নতুন প্রেসক্রিপশন',
  Clinical: 'ক্লিনিক্যাল',
  Practice: 'প্র্যাকটিস',
  Administration: 'প্রশাসন',
  'Search patients, prescriptions…': 'রোগী, প্রেসক্রিপশন খুঁজুন…',
  Online: 'অনলাইন',
  Offline: 'অফলাইন',
  'Good morning': 'শুভ সকাল',
  'Good afternoon': 'শুভ অপরাহ্ন',
  'Good evening': 'শুভ সন্ধ্যা',
};

export function useT() {
  const lang = useDB().settings.language;
  return (s: string) => (lang === 'bn' ? BN[s] ?? s : s);
}
