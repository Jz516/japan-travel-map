/**
 * English / Romaji -> Japanese Place, Municipality, Station, Railway & Hotel Name Resolver
 * - Instant offline Romaji/English dictionary (47 prefectures + 260+ cities, towns, villages, wards, stations & lines)
 * - Smart English hotel brand -> Japanese Katakana/Kanji converter
 * - Live OpenStreetMap Nominatim multilingual lookup (returns official Japanese name + Japanese address + exact GPS)
 */

import { normalizeQuery } from './utils.js?v=10';

// Comprehensive Romaji / English -> Japanese Kanji / Kana mapping
export const EN_TO_JP_GEO = {
  // --- 47 Prefectures ---
  'hokkaido': '北海道', 'aomori': '青森', 'iwate': '岩手', 'miyagi': '宮城', 'akita': '秋田',
  'yamagata': '山形', 'fukushima': '福島', 'ibaraki': '茨城', 'tochigi': '栃木', 'gunma': '群馬',
  'saitama': '埼玉', 'chiba': '千葉', 'tokyo': '東京', 'kanagawa': '神奈川', 'niigata': '新潟',
  'toyama': '富山', 'ishikawa': '石川', 'fukui': '福井', 'yamanashi': '山梨', 'nagano': '長野',
  'gifu': '岐阜', 'shizuoka': '静岡', 'aichi': '愛知', 'mie': '三重', 'shiga': '滋賀',
  'kyoto': '京都', 'osaka': '大阪', 'hyogo': '兵庫', 'nara': '奈良', 'wakayama': '和歌山',
  'tottori': '鳥取', 'shimane': '島根', 'okayama': '岡山', 'hiroshima': '広島', 'yamaguchi': '山口',
  'tokushima': '徳島', 'kagawa': '香川', 'ehime': '愛媛', 'kochi': '高知', 'fukuoka': '福岡',
  'saga': '佐賀', 'nagasaki': '長崎', 'kumamoto': '熊本', 'oita': '大分', 'miyazaki': '宮崎',
  'kagoshima': '鹿児島', 'okinawa': '沖縄',

  // --- Tokyo 23 Wards & Major Areas ---
  'chiyoda': '千代田', 'chuo': '中央', 'minato': '港', 'shinjuku': '新宿', 'bunkyo': '文京',
  'taito': '台東', 'sumida': '墨田', 'koto': '江東', 'shinagawa': '品川', 'meguro': '目黒',
  'ota': '大田', 'setagaya': '世田谷', 'shibuya': '渋谷', 'nakano': '中野', 'suginami': '杉並',
  'toshima': '豊島', 'kita': '北', 'arakawa': '荒川', 'itabashi': '板橋', 'nerima': '練馬',
  'adachi': '足立', 'katsushika': '葛飾', 'edogawa': '江戸川',
  'ginza': '銀座', 'asakusa': '浅草', 'ueno': '上野', 'akihabara': '秋葉原', 'ikebukuro': '池袋',
  'roppongi': '六本木', 'aoyama': '青山', 'omotesando': '表参道', 'harajuku': '原宿',
  'daikanyama': '代官山', 'ebisu': '恵比寿', 'nakameguro': '中目黒', 'odaiba': 'お台場',
  'tsukiji': '築地', 'toyosu': '豊洲', 'marunouchi': '丸の内', 'nihonbashi': '日本橋',
  'shimokitazawa': '下北沢', 'kichijoji': '吉祥寺', 'mitaka': '三鷹', 'machida': '町田',
  'hachioji': '八王子', 'tachikawa': '立川', 'haneda': '羽田', 'narita': '成田',
  'hanedaairport': '羽田空港', 'naritaairport': '成田空港',

  // --- Kanto & Izu / Fuji ---
  'yokohama': '横浜', 'minatomirai': 'みなとみらい', 'minatomirai21': 'みなとみらい',
  'sakuragicho': '桜木町', 'motomachi': '元町・中華街', 'chinatown': '元町・中華街',
  'kawasaki': '川崎', 'kamakura': '鎌倉', 'fujisawa': '藤沢',
  'enoshima': '江ノ島', 'shichirigahama': '七里ヶ浜', 'yuigahama': '由比ヶ浜', 'zushi': '逗子', 'hayama': '葉山', 'yokosuka': '横須賀',
  'odawara': '小田原', 'hakone': '箱根', 'hakoneyumoto': '箱根湯本', 'gora': '強羅',
  'yugawara': '湯河原', 'atami': '熱海', 'ito': '伊東', 'izu': '伊豆', 'shimoda': '下田',
  'izukyushimoda': '伊豆急下田', 'shuzenji': '修善寺', 'mishima': '三島', 'numazu': '沼津',
  'gotemba': '御殿場', 'fuji': '富士', 'kawaguchiko': '河口湖', 'fujikawaguchiko': '富士河口湖',
  'yamanakako': '山中湖', 'kofu': '甲府', 'otsuki': '大月',
  'nikko': '日光', 'tobunikko': '東武日光', 'kinugawa': '鬼怒川', 'kinugawaonsen': '鬼怒川温泉',
  'utsunomiya': '宇都宮', 'nasu': '那須', 'nasushiobara': '那須塩原', 'mashiko': '益子',
  'kusatsu': '草津', 'ikaho': '伊香保', 'minakami': 'みなかみ', 'takasaki': '高崎',
  'kawagoe': '川越', 'chichibu': '秩父', 'omiya': '大宮', 'maihama': '舞浜', 'urayasu': '浦安',
  'tsukuba': 'つくば', 'skytree': 'とうきょうスカイツリー', 'disney': '東京ディズニー', 'disneyland': '東京ディズニーランド', 'disneysea': '東京ディズニーシー',
  'rinku': 'りんくう', 'rinkutown': 'りんくうタウン', 'tomamu': 'トマム', 'galayuzawa': 'ガーラ湯沢',
  'universalcity': 'ユニバーサルシティ', 'universalstudios': 'ユニバーサルシティ', 'usj': 'ユニバーサルシティ',
  'mito': '水戸', 'hitachi': '日立', 'choshi': '銚子', 'kamogawa': '鴨川',

  // --- Hokkaido ---
  'sapporo': '札幌', 'otaru': '小樽', 'hakodate': '函館', 'shinhakodatehokuto': '新函館北斗',
  'asahikawa': '旭川', 'biei': '美瑛', 'furano': '富良野', 'niseko': 'ニセコ', 'kutchan': '倶知安',
  'noboribetsu': '登別', 'toya': '洞爺', 'toyako': '洞爺湖', 'tomakomai': '苫小牧', 'muroran': '室蘭',
  'chitose': '千歳', 'newchitose': '新千歳', 'newchitoseairport': '新千歳空港', 'jozankei': '定山渓',
  'obihiro': '帯広', 'kushiro': '釧路', 'akan': '阿寒', 'abashiri': '網走', 'shiretoko': '知床',
  'shari': '斜里', 'wakkanai': '稚内', 'rishiri': '利尻', 'rebun': '礼文', 'nemuro': '根室',
  'kitami': '北見', 'sounkyo': '層雲峡', 'shakotan': '積丹',

  // --- Tohoku ---
  'sendai': '仙台', 'matsushima': '松島', 'zao': '蔵王', 'ishinomaki': '石巻', 'shiogama': '塩竈',
  'hirosaki': '弘前', 'hachinohe': '八戸', 'shinaomori': '新青森', 'oirase': '奥入瀬', 'towada': '十和田',
  'morioka': '盛岡', 'hiraizumi': '平泉', 'hanamaki': '花巻', 'ichinoseki': '一関', 'miyako': '宮古',
  'kakunodate': '角館', 'nyuto': '乳頭', 'tazawako': '田沢湖', 'oga': '男鹿', 'yokote': '横手',
  'ginzan': '銀山', 'ginzanonsen': '銀山温泉', 'yonezawa': '米沢', 'tsuruoka': '鶴岡', 'sakata': '酒田', 'shinjo': '新庄',
  'aizu': '会津', 'aizuwakamatsu': '会津若松', 'ouchijuku': '大内宿', 'iwaki': 'いわき', 'koriyama': '郡山', 'bandai': '磐梯',

  // --- Chubu / Hokuriku / Shinshu ---
  'nagoya': '名古屋', 'kintetsunagoya': '近鉄名古屋', 'meitetsunagoya': '名鉄名古屋',
  'inuyama': '犬山', 'tokoname': '常滑', 'okazaki': '岡崎', 'toyohashi': '豊橋',
  'karuizawa': '軽井沢', 'matsumoto': '松本', 'kamikochi': '上高地', 'hakuba': '白馬',
  'nozawa': '野沢', 'nozawaonsen': '野沢温泉', 'shiga': '志賀', 'yamanouchi': '山ノ内',
  'suwa': '諏訪', 'narai': '奈良井', 'magome': '馬籠', 'tsumago': '妻籠', 'kiso': '木曽', 'ueda': '上田', 'bessho': '別所',
  'kanazawa': '金沢', 'kaga': '加賀', 'kagaonsen': '加賀温泉', 'komatsu': '小松', 'noto': '能登', 'wajima': '輪島', 'wakura': '和倉', 'wakuraonsen': '和倉温泉',
  'takaoka': '高岡', 'himi': '氷見', 'unazuki': '宇奈月', 'kurobe': '黒部', 'tateyama': '立山',
  'tsuruga': '敦賀', 'awara': 'あわら', 'echizen': '越前', 'eiheiji': '永平寺', 'obama': '小浜',
  'takayama': '高山', 'hidatakayama': '飛騨高山', 'shirakawa': '白川', 'shirakawago': '白川郷',
  'gero': '下呂', 'geroonsen': '下呂温泉', 'gujo': '郡上', 'furukawa': '古川', 'okuhida': '奥飛騨',
  'echigoyuzawa': '越後湯沢', 'yuzawa': '湯沢', 'sado': '佐渡', 'nagaoka': '長岡', 'joetsu': '上越', 'myoko': '妙高',
  'hamamatsu': '浜松', 'kakegawa': '掛川', 'ise': '伊勢', 'toba': '鳥羽', 'kashikojima': '賢島', 'matsusaka': '松阪', 'iga': '伊賀',

  // --- Kansai ---
  'higashiyama': '東山', 'sakyo': '左京', 'nakagyo': '中京', 'shimogyo': '下京', 'kamigyo': '上京',
  'ukyo': '右京', 'fushimi': '伏見', 'arashiyama': '嵐山', 'gion': '祇園', 'uji': '宇治',
  'amanohashidate': '天橋立', 'miyazu': '宮津', 'ine': '伊根', 'maizuru': '舞鶴', 'fukuchiyama': '福知山', 'kameoka': '亀岡',
  'shinosaka': '新大阪', 'umeda': '梅田', 'namba': '難波', 'osakanamba': '大阪難波',
  'shinsaibashi': '心斎橋', 'dotonbori': '道頓堀', 'tennoji': '天王寺', 'abeno': '阿倍野', 'sakai': '堺',
  'kansaiairport': '関西空港', 'kix': '関西空港', 'itami': '伊丹',
  'kobe': '神戸', 'sannomiya': '三宮', 'arima': '有馬', 'arimaonsen': '有馬温泉',
  'himeji': '姫路', 'kinosaki': '城崎', 'kinosakionsen': '城崎温泉', 'toyooka': '豊岡', 'awaji': '淡路', 'akashi': '明石',
  'yoshino': '吉野', 'asuka': '明日香', 'ikaruga': '斑鳩', 'kintetsunara': '近鉄奈良',
  'otsu': '大津', 'hikone': '彦根', 'nagahama': '長浜', 'omihachiman': '近江八幡', 'maibara': '米原', 'biwa': '琵琶',
  'koyasan': '高野山', 'koya': '高野', 'shirahama': '白浜', 'kumano': '熊野', 'shingu': '新宮', 'kiikatsuura': '紀伊勝浦', 'nachikatsuura': '那智勝浦',

  // --- Chugoku & Shikoku ---
  'kurashiki': '倉敷', 'kojima': '児島', 'bizen': '備前', 'tsuyama': '津山',
  'miyajima': '宮島', 'hatsukaichi': '廿日市', 'onomichi': '尾道', 'fukuyama': '福山', 'kure': '呉', 'tomonoura': '鞆の浦',
  'iwakuni': '岩国', 'shimonoseki': '下関', 'hagi': '萩', 'nagato': '長門', 'shinyamaguchi': '新山口',
  'izumo': '出雲', 'izumoshi': '出雲市', 'matsue': '松江', 'tamatsukuri': '玉造', 'tsuwano': '津和野', 'oki': '隠岐',
  'yonago': '米子', 'kurayoshi': '倉吉', 'sakaiminato': '境港', 'misasa': '三朝',
  'takamatsu': '高松', 'naoshima': '直島', 'teshima': '豊島', 'shodoshima': '小豆島', 'kotohira': '琴平', 'marugame': '丸亀',
  'matsuyama': '松山', 'dogo': '道後', 'dogoonsen': '道後温泉', 'imabari': '今治', 'uwajima': '宇和島', 'ozu': '大洲', 'uchiko': '内子',
  'naruto': '鳴門', 'iya': '祖谷', 'miyoshi': '三好',
  'shimanto': '四万十', 'nakamura': '中村',

  // --- Kyushu & Okinawa ---
  'hakata': '博多', 'tenjin': '天神', 'kokura': '小倉', 'kitakyushu': '北九州', 'moji': '門司',
  'dazaifu': '太宰府', 'yanagawa': '柳川', 'itoshima': '糸島', 'kurume': '久留米',
  'yufuin': '由布院', 'yufu': '由布', 'beppu': '別府', 'hita': '日田', 'usuki': '臼杵', 'kitsuki': '杵築',
  'aso': '阿蘇', 'kurokawa': '黒川', 'kurokawaonsen': '黒川温泉', 'amakusa': '天草', 'minamiaso': '南阿蘇',
  'sasebo': '佐世保', 'huistenbosch': 'ハウステンボス', 'shimabara': '島原', 'unzen': '雲仙', 'goto': '五島', 'hirado': '平戸',
  'takeo': '武雄', 'takeoonsen': '武雄温泉', 'ureshino': '嬉野', 'arita': '有田', 'karatsu': '唐津',
  'takachiho': '高千穂', 'aoshima': '青島', 'nichinan': '日南',
  'kagoshimachuo': '鹿児島中央', 'ibusuki': '指宿', 'kirishima': '霧島', 'sakurajima': '桜島',
  'yakushima': '屋久島', 'amami': '奄美', 'tanegashima': '種子島',
  'naha': '那覇', 'chatan': '北谷', 'onna': '恩納', 'nago': '名護', 'motobu': '本部',
  'ishigaki': '石垣', 'miyakojima': '宮古島', 'taketomi': '竹富', 'iriomote': '西表', 'zamami': '座間味', 'kumejima': '久米島',

  // --- Major Railway Line & Operator Romaji ---
  'shinkansen': '新幹線', 'tokaido': '東海道', 'sanyo': '山陽', 'tohoku': '東北',
  'hokuriku': '北陸', 'joetsu': '上越', 'kyushu': '九州', 'yamanote': '山手',
  'keihintohoku': '京浜東北', 'sobu': '総武', 'yokosuka': '横須賀', 'saikyo': '埼京',
  'shonanshinjuku': '湘南新宿', 'joban': '常磐', 'keiyo': '京葉', 'musashino': '武蔵野',
  'enoden': '江ノ島電鉄', 'tadami': '只見', 'gono': '五能', 'kosei': '湖西', 'sanin': '山陰',
  'kyudai': '久大', 'hohi': '豊肥', 'kisei': '紀勢', 'hanwa': '阪和', 'takayama': '高山',
  'kintetsu': '近畿日本鉄道', 'odakyu': '小田急', 'keihan': '京阪', 'hankyu': '阪急',
  'tokyu': '東急', 'tobu': '東武', 'seibu': '西武', 'keisei': '京成', 'nankai': '南海',
  'meitetsu': '名鉄', 'keio': '京王', 'hanshin': '阪神', 'marunouchi': '丸ノ内',
  'hibiya': '日比谷', 'tozai': '東西', 'chiyoda': '千代田', 'yurakucho': '有楽町',
  'hanzomon': '半蔵門', 'namboku': '南北', 'fukutoshin': '副都心', 'oedo': '大江戸',
  'midosuji': '御堂筋', 'karasuma': '烏丸', 'yurikamome': 'ゆりかもめ'
};

// Well-known hotel & ryokan brands (English -> Japanese) for places where OSM only has an English tag
const HOTEL_BRAND_EN_TO_JP = [
  [/\bPark Hyatt\b/i, 'パーク ハイアット'],
  [/\bGrand Hyatt\b/i, 'グランド ハイアット'],
  [/\bHyatt Regency\b/i, 'ハイアット リージェンシー'],
  [/\bHyatt Centric\b/i, 'ハイアット セントリック'],
  [/\bHyatt Place\b/i, 'ハイアット プレイス'],
  [/\bAndaz\b/i, 'アンダーズ'],
  [/\bThe Ritz-Carlton\b|\bRitz-Carlton\b/i, 'ザ・リッツ・カールトン'],
  [/\bFour Seasons Hotel\b|\bFour Seasons\b/i, 'フォーシーズンズホテル'],
  [/\bMandarin Oriental\b/i, 'マンダリン オリエンタル'],
  [/\bThe Peninsula\b|\bPeninsula\b/i, 'ザ・ペニンシュラ'],
  [/\bAman\b/i, 'アマン'],
  [/\bJanu\b/i, 'ジャヌ'],
  [/\bBulgari Hotel\b|\bBvlgari Hotel\b/i, 'ブルガリ ホテル'],
  [/\bThe Tokyo EDITION\b|\bEDITION\b/i, 'エディション'],
  [/\bConrad\b/i, 'コンラッド'],
  [/\bWaldorf Astoria\b/i, 'ウォルドーフ・アストリア'],
  [/\bHilton\b/i, 'ヒルトン'],
  [/\bDoubleTree by Hilton\b|\bDoubleTree\b/i, 'ダブルツリーbyヒルトン'],
  [/\bShangri-La\b/i, 'シャングリ・ラ'],
  [/\bInterContinental\b/i, 'インターコンチネンタル'],
  [/\bKimpton\b/i, 'キンプトン'],
  [/\bSt\.?\s*Regis\b/i, 'セントレジスホテル'],
  [/\bThe Luxury Collection\b/i, 'ラグジュアリーコレクション'],
  [/\bJW Marriott\b/i, 'JWマリオット・ホテル'],
  [/\bMarriott\b/i, 'マリオット・ホテル'],
  [/\bWestin\b/i, 'ウェスティンホテル'],
  [/\bSheraton\b/i, 'シェラトン'],
  [/\bCourtyard by Marriott\b|\bCourtyard\b/i, 'コートヤード・バイ・マリオット'],
  [/\bAloft\b/i, 'アロフト'],
  [/\bMoxy\b/i, 'モクシー'],
  [/\bAce Hotel\b/i, 'エースホテル'],
  [/\bHoshinoya\b/i, '星のや'],
  [/\bHoshino Resorts KAI\b|\bKAI\b/i, '界'],
  [/\bRisonare\b/i, 'リゾナーレ'],
  [/\bImperial Hotel\b/i, '帝国ホテル'],
  [/\bHotel Okura\b|\bThe Okura\b/i, 'ホテルオークラ'],
  [/\bHotel New Otani\b|\bNew Otani\b/i, 'ホテルニューオータニ'],
  [/\bPalace Hotel\b/i, 'パレスホテル'],
  [/\bTokyo Station Hotel\b/i, '東京ステーションホテル'],
  [/\bHotel Nikko\b/i, 'ホテル日航'],
  [/\bPrince Hotel\b/i, 'プリンスホテル'],
  [/\bThe Prince\b/i, 'ザ・プリンス'],
  [/\bMitsui Garden Hotel\b|\bMitsui Garden\b/i, '三井ガーデンホテル'],
  [/\bThe Celestine\b|\bHotel The Celestine\b/i, 'ホテル ザ セレスティン'],
  [/\bDormy Inn\b/i, 'ドーミーイン'],
  [/\bOnyado Nono\b/i, '御宿 野乃'],
  [/\bLa Vista\b/i, 'ラビスタ'],
  [/\bCandeo Hotels\b|\bCandeo\b/i, 'カンデオホテルズ'],
  [/\bDaiwa Roynet Hotel\b|\bDaiwa Roynet\b/i, 'ダイワロイネットホテル'],
  [/\bRichmond Hotel\b/i, 'リッチモンドホテル'],
  [/\bSotetsu Fresa Inn\b/i, '相鉄フレッサイン'],
  [/\bAPA Hotel\b/i, 'アパホテル'],
  [/\bToyoko Inn\b/i, '東横INN'],
  [/\bSuper Hotel\b/i, 'スーパーホテル'],
  [/\bRoute Inn\b/i, 'ホテルルートイン'],
  [/\bTokyu Stay\b/i, '東急ステイ'],
  [/\bCerulean Tower\b/i, 'セルリアンタワー東急ホテル'],
  [/\bJR East Hotel Mets\b|\bHotel Mets\b/i, 'JR東日本ホテルメッツ'],
  [/\bHotel Granvia\b|\bGranvia\b/i, 'ホテルグランヴィア'],
  [/\bCross Hotel\b/i, 'クロスホテル'],
  [/\bGora Kadan\b/i, '強羅花壇'],
  [/\bFufu\b/i, 'ふふ'],
  [/\bSuiran\b/i, '翠嵐 ラグジュアリーコレクションホテル'],
  [/\bTawaraya\b/i, '俵屋旅館'],
  [/\bHiiragiya\b/i, '柊家旅館'],
  [/\bAsaba\b/i, 'あさば'],
  [/\bKagaya\b/i, '加賀屋']
];

// Chinese common names -> Japanese Hiragana / Katakana / Special-Kanji station & place names
const CN_PHRASE_TO_JP = {
  '港未来': 'みなとみらい',
  '港未来21': 'みなとみらい',
  '横滨港未来': 'みなとみらい',
  '晴空塔': 'とうきょうスカイツリー',
  '东京晴空塔': 'とうきょうスカイツリー',
  '天空树': 'とうきょうスカイツリー',
  '环球影城': 'ユニバーサルシティ',
  '大阪环球影城': 'ユニバーサルシティ',
  '迪士尼': '東京ディズニー',
  '迪士尼乐园': '東京ディズニーランド',
  '迪士尼海洋': '東京ディズニーシー',
  '台场': 'お台場',
  '御台场': 'お台場',
  '临空城': 'りんくうタウン',
  '临空镇': 'りんくうタウン',
  '二世谷': 'ニセコ',
  '新雪谷': 'ニセコ',
  '托马姆': 'トマム',
  '筑波': 'つくば',
  '埼玉新都心': 'さいたま新都心',
  '磐城': 'いわき',
  '芦原': 'あわら',
  '芦原温泉': 'あわら温泉',
  '豪斯登堡': 'ハウステンボス',
  '汤布院': '由布院',
  '江之岛': '江ノ島',
  '七里滨': '七里ヶ浜',
  '由比滨': '由比ヶ浜',
  '自由之丘': '自由が丘',
  '自由丘': '自由が丘',
  '霞关': '霞ヶ関',
  '市谷': '市ヶ谷',
  '千驮谷': '千駄ヶ谷',
  '茅崎': '茅ヶ崎',
  '三宫': '三ノ宮',
  '三之宫': '三ノ宮',
  '羽田机场': '羽田空港',
  '成田机场': '成田空港',
  '关西机场': '関西空港',
  '关西国际机场': '関西空港',
  '新千岁机场': '新千歳空港',
  '中部机场': '中部国際空港',
  '中部国际机场': '中部国際空港',
  '福冈机场': '福岡空港',
  '那霸机场': '那覇空港',
  '机场': '空港',
  'gala汤泽': 'ガーラ湯沢'
};

const CJK_RE = /[\u3040-\u30ff\u3400-\u9fff]/;

export function hasJapaneseChars(str) {
  return CJK_RE.test(str || '');
}

/**
 * Expand a search query (English/Romaji/Chinese/Japanese) into normalized Japanese terms
 * so all local search bars (municipalities, stations, railway lines) match English & Chinese input seamlessly!
 */
export function expandSearchTerms(rawQuery) {
  const raw = String(rawQuery || '').trim();
  if (!raw) return [];
  const terms = new Set();
  const baseNorm = normalizeQuery(raw);
  if (baseNorm) terms.add(baseNorm);

  // Strip trailing Chinese "站" / Japanese "駅" when matching station names (e.g. "港未来站" -> "港未来")
  const rawNoStn = raw.replace(/[站駅]$/, '').trim();
  if (rawNoStn && rawNoStn !== raw) {
    terms.add(normalizeQuery(rawNoStn));
  }

  // Chinese phrase -> Japanese Kana / special-kanji mapping (e.g. "港未来" -> "みなとみらい", "关西机场" -> "関西空港")
  const lowerRaw = rawNoStn.toLowerCase().replace(/\s+/g, '');
  if (CN_PHRASE_TO_JP[lowerRaw]) {
    terms.add(CN_PHRASE_TO_JP[lowerRaw]);
  }
  for (const [cn, jp] of Object.entries(CN_PHRASE_TO_JP)) {
    if (lowerRaw.includes(cn)) {
      terms.add(jp);
      const replaced = lowerRaw.replace(cn, jp);
      terms.add(normalizeQuery(replaced));
    }
  }

  // Full compact English lookup (e.g. "Shin-Osaka" -> "shinosaka" -> "新大阪")
  const compactEn = raw.toLowerCase().replace(/[\s\-_'’.,]+/g, '');
  if (EN_TO_JP_GEO[compactEn]) {
    terms.add(EN_TO_JP_GEO[compactEn]);
  }

  // Strip common English suffixes like "city", "ward", "station", "prefecture", "line", "onsen", "airport"
  const stripped = compactEn.replace(/(prefecture|station|city|ward|town|village|line|airport)$/i, '');
  if (stripped && EN_TO_JP_GEO[stripped]) {
    terms.add(EN_TO_JP_GEO[stripped]);
  }

  // Token-by-token translation (e.g. "Tokaido Shinkansen" -> "東海道新幹線" + "東海道")
  const words = raw.toLowerCase().split(/[\s\-/,]+/).filter(Boolean);
  if (words.length >= 1) {
    const mapped = [];
    for (const w of words) {
      if (EN_TO_JP_GEO[w]) {
        terms.add(EN_TO_JP_GEO[w]);
        mapped.push(EN_TO_JP_GEO[w]);
      } else if (w.length >= 4) {
        // Prefix match for partial typing like "shirak" -> "白川", "higas" -> "東山", "yufu" -> "由布院"
        let prefixHits = 0;
        for (const [k, v] of Object.entries(EN_TO_JP_GEO)) {
          if (k.startsWith(w)) {
            terms.add(v);
            if (++prefixHits >= 4) break;
          }
        }
      }
    }
    if (mapped.length >= 2) {
      terms.add(mapped.join(''));
    }
  }

  return Array.from(terms);
}

/**
 * Convert an English hotel / place name into a clean Japanese equivalent when OSM only has an English tag.
 */
export function convertEnglishNameToJapanese(enName) {
  if (!enName || hasJapaneseChars(enName)) return enName || '';
  let result = enName.trim();
  let changed = false;

  for (const [re, jp] of HOTEL_BRAND_EN_TO_JP) {
    if (re.test(result)) {
      result = result.replace(re, jp);
      changed = true;
      break;
    }
  }

  // Translate trailing/embedded Japanese city or area names (e.g. "Kyoto" -> "京都")
  result = result.replace(/\b([A-Za-z][A-Za-z\-]{2,})\b/g, (match) => {
    const key = match.toLowerCase().replace(/-/g, '');
    if (EN_TO_JP_GEO[key]) {
      changed = true;
      return EN_TO_JP_GEO[key];
    }
    if (key === 'hotel') { changed = true; return 'ホテル'; }
    if (key === 'ryokan') { changed = true; return '旅館'; }
    if (key === 'onsen') { changed = true; return '温泉'; }
    if (key === 'station') { changed = true; return '駅'; }
    if (key === 'temple') { changed = true; return '寺'; }
    if (key === 'shrine') { changed = true; return '神社'; }
    if (key === 'castle') { changed = true; return '城'; }
    if (key === 'park') { changed = true; return '公園'; }
    if (key === 'garden') { changed = true; return '庭園'; }
    if (key === 'market') { changed = true; return '市場'; }
    if (key === 'bridge') { changed = true; return '橋'; }
    if (key === 'mountain' || key === 'mt') { changed = true; return '山'; }
    if (key === 'lake') { changed = true; return '湖'; }
    if (key === 'island') { changed = true; return '島'; }
    return match;
  });

  // Clean up duplicate spaces around Japanese characters
  result = result.replace(/\s+/g, ' ').trim();
  return changed ? result : enName;
}

/**
 * Format Nominatim addressdetails into a crisp Japanese-order address (都道府県 + 市区町村 + 町域).
 */
function formatJapaneseAddress(item) {
  const a = item.address || {};
  const parts = [
    a.province || a.state || '',
    a.county || '',
    a.city || a.town || a.village || '',
    a.city_district || a.suburb || a.borough || '',
    a.neighbourhood || a.quarter || a.road || ''
  ].filter(Boolean);
  // Deduplicate adjacent identical tokens
  const uniq = [];
  for (const p of parts) {
    if (!uniq.includes(p)) uniq.push(p);
  }
  if (uniq.length) return uniq.join(' ');
  return (item.display_name || '').split(',').slice(0, 3).join(' ');
}

/**
 * Live multilingual search via OpenStreetMap Nominatim (Japan-biased).
 * Converts English hotel / restaurant / landmark queries into their official Japanese name,
 * Japanese address, and exact coordinates.
 */
export async function searchJapanPlacesOnline(rawQuery, limit = 6) {
  const q = String(rawQuery || '').trim();
  if (!q) return [];

  const doFetch = async (queryText) => {
    const url =
      `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=jp&namedetails=1&addressdetails=1&limit=${limit}&accept-language=ja,zh-CN,en&q=${encodeURIComponent(queryText)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  };

  let items = await doFetch(q);

  // If English query returned nothing, retry once using our offline English->Japanese conversion
  if (!items.length && !hasJapaneseChars(q)) {
    const jpFallback = convertEnglishNameToJapanese(q);
    if (jpFallback && jpFallback !== q) {
      items = await doFetch(jpFallback);
    }
  }

  return items.map((it) => {
    const nd = it.namedetails || {};
    const rawJa =
      (hasJapaneseChars(nd['name:ja']) ? nd['name:ja'] : '') ||
      (hasJapaneseChars(nd.name) ? nd.name : '') ||
      (hasJapaneseChars(it.name) ? it.name : '');
    const rawEn = nd['name:en'] || (!hasJapaneseChars(nd.name) ? nd.name : '') || (!hasJapaneseChars(it.name) ? it.name : '');
    const rawZh = nd['name:zh'] || nd['name:zh-Hans'] || '';
    const jpName = rawJa || convertEnglishNameToJapanese(rawEn || it.name || q);
    return {
      jpName,
      zhName: rawZh,
      enName: rawEn || (!hasJapaneseChars(it.name) ? it.name : ''),
      jpAddress: formatJapaneseAddress(it),
      lat: parseFloat(it.lat),
      lng: parseFloat(it.lon),
      category: it.type || it.category || ''
    };
  });
}
