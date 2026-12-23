import {language, write} from '../board-games/ui.mjs';
export const locales = {ko:'한국어', en:'English', hi:'हिन्दी', bn:'বাংলা', id:'Indonesia', ur:'اردو', ar:'العربية'};
const extras = [
  ['처음에는 1분 정도 걸릴 수 있어요.', 'Finding rooms can take about a minute.',
   'कमरे खोजने में लगभग एक मिनट लग सकता है।', 'রুম খুঁজতে প্রায় এক মিনিট লাগতে পারে।',
   'Pencarian ruang bisa memakan waktu sekitar satu menit.', 'کمرے تلاش کرنے میں تقریباً ایک منٹ لگ سکتا ہے۔', 'قد يستغرق العثور على الغرف نحو دقيقة.'],
  ['온라인 방은 공개되며 다른 참가자가 내 IP 주소를 볼 수 있어요.', 'Rooms are public. Other players may see your IP address.',
   'कमरे सार्वजनिक हैं। दूसरे खिलाड़ी आपका IP पता देख सकते हैं।', 'রুমগুলো সবার জন্য খোলা। অন্য খেলোয়াড়রা আপনার IP ঠিকানা দেখতে পারেন।',
   'Ruang bersifat publik. Pemain lain dapat melihat alamat IP Anda.', 'کمرے عوامی ہیں۔ دوسرے کھلاڑی آپ کا آئی پی پتہ دیکھ سکتے ہیں۔', 'الغرف عامة وقد يرى اللاعبون الآخرون عنوان IP الخاص بك.'],
  ['방 목록 새로고침', 'Refresh rooms', 'कमरे फिर खोजें', 'রুমের তালিকা রিফ্রেশ করুন', 'Muat ulang ruang', 'کمرے دوبارہ تلاش کریں', 'تحديث الغرف'],
  ['방을 공개하는 중', 'Publishing room…', 'कमरा प्रकाशित हो रहा है…', 'রুম প্রকাশ করা হচ্ছে…', 'Mempublikasikan ruang…', 'کمرہ شائع ہو رہا ہے…', 'جارٍ نشر الغرفة…'],
  ['방을 공개하지 못했어요. 다시 시도 중이에요.', 'Room listing failed. Retrying…', 'कमरा प्रकाशित नहीं हुआ। फिर कोशिश जारी है।', 'রুম প্রকাশ করা যায়নি। আবার চেষ্টা করা হচ্ছে।', 'Ruang belum terdaftar. Mencoba lagi…', 'کمرہ شائع نہیں ہوا۔ دوبارہ کوشش ہو رہی ہے۔', 'تعذّر نشر الغرفة. جارٍ إعادة المحاولة…'],
  ['이 브라우저에서는 판을 저장할 수 없어요.', 'This browser cannot save this game.', 'इस ब्राउज़र में खेल सेव नहीं हो सकता।', 'এই ব্রাউজারে খেলা সেভ করা যাচ্ছে না।', 'Peramban ini tidak dapat menyimpan permainan.', 'یہ براؤزر کھیل محفوظ نہیں کر سکتا۔', 'يتعذّر حفظ اللعبة في هذا المتصفح.'],
  ['주사위를 굴릴 시간은 10초, 말을 고를 시간은 15초예요.', 'You have 10 seconds to roll and 15 to choose a piece.',
   'पासा फेंकने के लिए 10 और गोटी चुनने के लिए 15 सेकंड हैं।', 'ছক্কা ফেলতে ১০ এবং গুটি বাছতে ১৫ সেকেন্ড পাবেন।', 'Waktu melempar 10 detik, memilih pion 15 detik.', 'پاسا پھینکنے کے لیے 10 اور مہرہ چننے کے لیے 15 سیکنڈ ہیں۔', 'لديك 10 ثوانٍ لرمي النرد و15 لاختيار قطعة.']
];
const values = new Map();
export let lang = language('maru.language', Object.keys(locales));
export function apply(value, save = true) {
  if (!Object.hasOwn(locales, value)) return;
  lang = document.documentElement.lang = value;
  document.documentElement.dir = ['ar', 'ur'].includes(value) ? 'rtl' : 'ltr';
  if (save) write('maru.language', value);
  document.title = t('루도 마루') + ' · purehero';
}
export async function load() {
  const response = await fetch('./assets/strings.tsv');
  if (!response.ok) throw new Error('Missing translations');
  const lines = (await response.text()).split(/\r?\n/).map(row => row.split('\t'));
  const languages = lines.shift();
  for (const row of [...lines, ...extras]) {
    if (row[0]) values.set(row[0], Object.fromEntries(languages.map((language, i) => [language, row[i]])));
  }
  apply(lang, false);
}
export function t(source, args = {}) {
  const local = values.get(source);
  return (local?.[lang] || local?.en || source).replace(/\{(\w+)\}/g, (match, key) =>
    Object.hasOwn(args, key) ? String(args[key]) : match);
}
export function notice(source) {
  const extra = ' 한 번 더 굴려요.';
  const miss = /^([1-4])번 플레이어는 다음 차례에 6이 나와요!$/.exec(source);
  if (miss) return t('{n}번 플레이어는 다음 차례에 6이 나와요!', {n: miss[1]});
  return source.endsWith(extra) ? t(source.slice(0, -extra.length)) + t(extra) : t(source);
}
