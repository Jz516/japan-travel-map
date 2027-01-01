/**
 * Comprehensive English / Romaji / Chinese -> Japanese Train Service Dictionary
 * Covers Shinkansen, JR Limited Express (all 6 JR companies), Joyful Trains, and Private Railway Limited Expresses.
 * Supports automatic train-number preservation: e.g., "Hida 5" -> "ひだ 5号", "Nozomi 24" -> "のぞみ 24号".
 */

import { normalizeQuery } from './utils.js?v=10';

export const JAPAN_TRAINS = [
  // ==================== CONVENTIONAL / LOCAL / RAPID SERVICE TYPES (在来线通用种别) ====================
  { ja: '普通', prefix: '在来線', en: ['Local', 'Futsu', 'Kakueki', 'All Stops', 'Ordinary'], zh: '普通列车 (在来线/各站停车)', kind: 'jr', operator: 'JR / 各社在来線', corridor: '在来線 普通・各駅停車', stops: null, avoidShinkansen: true },
  { ja: '各駅停車', prefix: '在来線', en: ['Local (All Stops)', 'Kakueki Teisha', 'Local'], zh: '各站停车 (在来线)', kind: 'jr', operator: 'JR / 私鉄・地下鉄', corridor: '在来線 各駅停車', stops: null, avoidShinkansen: true },
  { ja: '快速', prefix: '在来線', en: ['Rapid', 'Kaisoku'], zh: '快速列车 (在来线)', kind: 'jr', operator: 'JR / 各社在来線', corridor: '在来線 快速', stops: null, avoidShinkansen: true },
  { ja: '新快速', prefix: '在来線', en: ['Special Rapid', 'New Rapid', 'Shinkaisoku'], zh: '新快速 (JR西日本/东海)', kind: 'jr', operator: 'JR西日本・JR東海', corridor: '山陽・東海道・湖西・北陸線', stops: ['姫路', '大阪', '京都', '敦賀'], avoidShinkansen: true },
  { ja: '特別快速', prefix: '在来線', en: ['Special Rapid', 'Tokubetsu Kaisoku', 'Tokukai'], zh: '特别快速 (在来线)', kind: 'jr', operator: 'JR東日本・JR東海', corridor: '中央線・湘南新宿・東海道線', stops: null, avoidShinkansen: true },
  { ja: '区間快速', prefix: '在来線', en: ['Section Rapid', 'Semi-Rapid', 'Sub-Rapid', 'Kukan Kaisoku'], zh: '区间快速 (在来线)', kind: 'jr', operator: 'JR / 各社在来線', corridor: '在来線 区間快速', stops: null, avoidShinkansen: true },
  { ja: '通勤快速', prefix: '在来線', en: ['Commuter Rapid', 'Tsukin Kaisoku'], zh: '通勤快速 (在来线)', kind: 'jr', operator: 'JR / 各社在来線', corridor: '在来線 通勤快速', stops: null, avoidShinkansen: true },
  { ja: '準急', prefix: '在来線', en: ['Semi-Express', 'Semi Express', 'Junkyuu', 'Junkyu'], zh: '准急 (私铁/在来线)', kind: 'private', operator: '各社私鉄', corridor: '私鉄 準急', stops: null, avoidShinkansen: true },
  { ja: '急行', prefix: '在来線', en: ['Express', 'Kyuko', 'Kyuukou'], zh: '急行 (私铁/在来线)', kind: 'private', operator: '各社私鉄・JR', corridor: '在来線・私鉄 急行', stops: null, avoidShinkansen: true },
  { ja: '快速急行', prefix: '在来線', en: ['Rapid Express', 'Kaisoku Kyuko'], zh: '快速急行', kind: 'private', operator: '各社私鉄', corridor: '私鉄 快速急行', stops: null, avoidShinkansen: true },
  { ja: '区間急行', prefix: '在来線', en: ['Section Express', 'Kukan Kyuko'], zh: '区间急行', kind: 'private', operator: '各社私鉄', corridor: '私鉄 区間急行', stops: null, avoidShinkansen: true },
  { ja: '快速特急', prefix: '私鉄', en: ['Rapid Limited Express', 'Kaitoku', 'Kaisoku Tokkyu'], zh: '快速特急 / 快特', kind: 'private', operator: '京急・阪急・京阪等', corridor: '私鉄 快速特急・快特', stops: null, avoidShinkansen: true },
  { ja: 'アクセス特急', prefix: '京成', en: ['Access Express'], zh: 'Access 特急', kind: 'private', operator: '京成電鉄', corridor: '成田スカイアクセス線', stops: ['成田空港', '押上'], avoidShinkansen: true },
  { ja: '湘南新宿ライン', prefix: 'JR', en: ['Shonan-Shinjuku Line', 'Shonan Shinjuku'], zh: '湘南新宿线 (在来线直通)', kind: 'jr', operator: 'JR東日本', corridor: '東北・山手貨物・横須賀・東海道線', stops: ['大宮', '新宿', '横浜', '鎌倉'], avoidShinkansen: true },
  { ja: '上野東京ライン', prefix: 'JR', en: ['Ueno-Tokyo Line', 'Ueno Tokyo'], zh: '上野东京线 (在来线直通)', kind: 'jr', operator: 'JR東日本', corridor: '東北・東海道線', stops: ['大宮', '上野', '東京', '横浜', '熱海'], avoidShinkansen: true },

  // ==================== MAJOR PASSENGER OPERATING LINES (N02正式路線の運転系統・愛称) ====================
  { ja: '京浜東北線・根岸線', prefix: 'JR', en: ['Keihin-Tohoku Line', 'Keihin Tohoku', 'Keihin-Tohoku', 'Negishi Line'], zh: '京滨东北线 / 根岸线', kind: 'jr', operator: 'JR東日本', corridor: '東北・東海道・根岸線', stops: ['大宮', '上野', '東京', '品川', '横浜', '桜木町', '大船'], avoidShinkansen: true },
  { ja: '埼京線', prefix: 'JR', en: ['Saikyo Line', 'Saikyo'], zh: '埼京线', kind: 'jr', operator: 'JR東日本', corridor: '東北・赤羽・山手線', stops: ['大宮', '池袋', '新宿', '渋谷', '大崎'], avoidShinkansen: true },
  { ja: '宇都宮線', prefix: 'JR', en: ['Utsunomiya Line', 'Utsunomiya'], zh: '宇都宫线 (东北本线)', kind: 'jr', operator: 'JR東日本', corridor: '東北本線', stops: ['東京', '上野', '大宮', '宇都宮'], avoidShinkansen: true },
  { ja: '中央・総武線各駅停車', prefix: 'JR', en: ['Chuo-Sobu Line', 'Chuo Sobu', 'Sobu Local'], zh: '中央·总武线各站停车', kind: 'jr', operator: 'JR東日本', corridor: '中央・総武線', stops: ['三鷹', '新宿', '秋葉原', '千葉'], avoidShinkansen: true },
  { ja: '横須賀・総武快速線', prefix: 'JR', en: ['Yokosuka-Sobu Line', 'Yokosuka Line', 'Sobu Rapid'], zh: '横须贺·总武快速线', kind: 'jr', operator: 'JR東日本', corridor: '総武・横須賀線', stops: ['千葉', '東京', '横浜', '鎌倉', '久里浜'], avoidShinkansen: true },
  { ja: 'JR京都線', prefix: 'JR', en: ['JR Kyoto Line', 'Kyoto Line'], zh: 'JR京都线 (东海道本线)', kind: 'jr', operator: 'JR西日本', corridor: '東海道本線', stops: ['大阪', '新大阪', '京都'], avoidShinkansen: true },
  { ja: 'JR神戸線', prefix: 'JR', en: ['JR Kobe Line', 'Kobe Line'], zh: 'JR神户线 (东海道·山阳本线)', kind: 'jr', operator: 'JR西日本', corridor: '東海道・山陽本線', stops: ['大阪', '三ノ宮', '姫路'], avoidShinkansen: true },
  { ja: '琵琶湖線', prefix: 'JR', en: ['Biwako Line', 'Biwako'], zh: '琵琶湖线 (东海道·北陆本线)', kind: 'jr', operator: 'JR西日本', corridor: '東海道・北陸本線', stops: ['京都', '大津', '米原'], avoidShinkansen: true },
  { ja: '大和路線', prefix: 'JR', en: ['Yamatoji Line', 'Yamatoji'], zh: '大和路线 (关西本线)', kind: 'jr', operator: 'JR西日本', corridor: '関西本線', stops: ['JR難波', '天王寺', '奈良'], avoidShinkansen: true },
  { ja: 'JR宝塚線', prefix: 'JR', en: ['JR Takarazuka Line', 'Takarazuka Line'], zh: 'JR宝冢线 (福知山线)', kind: 'jr', operator: 'JR西日本', corridor: '東海道・福知山線', stops: ['大阪', '尼崎', '宝塚', '篠山口'], avoidShinkansen: true },
  { ja: '学研都市線', prefix: 'JR', en: ['Gakkentoshi Line', 'Gakkentoshi'], zh: '学研都市线 (片町线)', kind: 'jr', operator: 'JR西日本', corridor: '片町線', stops: ['京橋', '木津'], avoidShinkansen: true },
  { ja: '嵯峨野線', prefix: 'JR', en: ['Sagano Line', 'JR Sagano', 'Sagano'], zh: '嵯峨野线 (山阴本线)', kind: 'jr', operator: 'JR西日本', corridor: '山陰本線', stops: ['京都', '嵯峨嵐山', '亀岡', '園部'], avoidShinkansen: true },
  { ja: 'JRゆめ咲線', prefix: 'JR', en: ['Yumesaki Line', 'JR Yumesaki', 'Sakurajima Line', 'USJ'], zh: 'JR梦咲线 (环球影城线)', kind: 'jr', operator: 'JR西日本', corridor: '桜島線', stops: ['西九条', 'ユニバーサルシティ', '桜島'], avoidShinkansen: true },
  { ja: '瀬戸大橋線', prefix: 'JR', en: ['Seto-Ohashi Line', 'Seto Ohashi'], zh: '濑户大桥线', kind: 'jr', operator: 'JR西日本・JR四国', corridor: '宇野・本四備讃・予讃線', stops: ['岡山', '児島', '高松'], avoidShinkansen: true },
  { ja: '東武スカイツリーライン', prefix: '東武', en: ['Tobu Skytree Line', 'Skytree Line'], zh: '东武晴空塔线 (伊势崎线)', kind: 'private', operator: '東武鉄道', corridor: '東武伊勢崎線', stops: ['浅草', '北千住', '東武動物公園'], avoidShinkansen: true },
  { ja: 'つくばエクスプレス', prefix: 'TX', en: ['Tsukuba Express', 'TX'], zh: '筑波快线 (常磐新线)', kind: 'private', operator: '首都圏新都市鉄道', corridor: '常磐新線', stops: ['秋葉原', '北千住', 'つくば'], avoidShinkansen: true },
  { ja: 'りんかい線', prefix: '東京臨海', en: ['Rinkai Line', 'Rinkai'], zh: '临海线 (台场)', kind: 'private', operator: '東京臨海高速鉄道', corridor: '臨海副都心線', stops: ['新木場', '大崎'], avoidShinkansen: true },
  { ja: 'ゆりかもめ', prefix: '新交通', en: ['Yurikamome', 'Odaiba'], zh: '百合海鸥号 (台场)', kind: 'metro', operator: 'ゆりかもめ', corridor: '東京臨海新交通臨海線', stops: ['新橋', 'お台場海浜公園', '豊洲'], avoidShinkansen: true },

  // ==================== SHINKANSEN ====================
  { ja: 'のぞみ', prefix: '新幹線', en: ['Nozomi'], zh: '希望号', kind: 'shinkansen', operator: 'JR東海・JR西日本', corridor: '東海道・山陽新幹線', stops: ['東京', '新大阪', '博多'], avoidShinkansen: false },
  { ja: 'ひかり', prefix: '新幹線', en: ['Hikari'], zh: '光号', kind: 'shinkansen', operator: 'JR東海・JR西日本', corridor: '東海道・山陽新幹線', stops: ['東京', '京都', '新大阪'], avoidShinkansen: false },
  { ja: 'こだま', prefix: '新幹線', en: ['Kodama'], zh: '回声号', kind: 'shinkansen', operator: 'JR東海・JR西日本', corridor: '東海道・山陽新幹線', stops: ['東京', '名古屋', '新大阪'], avoidShinkansen: false },
  { ja: 'みずほ', prefix: '新幹線', en: ['Mizuho'], zh: '瑞穗号', kind: 'shinkansen', operator: 'JR西日本・JR九州', corridor: '山陽・九州新幹線', stops: ['新大阪', '博多', '鹿児島中央'], avoidShinkansen: false },
  { ja: 'さくら', prefix: '新幹線', en: ['Sakura'], zh: '樱花号', kind: 'shinkansen', operator: 'JR西日本・JR九州', corridor: '山陽・九州新幹線', stops: ['新大阪', '博多', '鹿児島中央'], avoidShinkansen: false },
  { ja: 'つばめ', prefix: '新幹線', en: ['Tsubame'], zh: '燕号', kind: 'shinkansen', operator: 'JR九州', corridor: '九州新幹線', stops: ['博多', '熊本', '鹿児島中央'], avoidShinkansen: false },
  { ja: 'はやぶさ', prefix: '新幹線', en: ['Hayabusa'], zh: '隼号', kind: 'shinkansen', operator: 'JR東日本・JR北海道', corridor: '東北・北海道新幹線', stops: ['東京', '仙台', '新青森', '新函館北斗'], avoidShinkansen: false },
  { ja: 'はやて', prefix: '新幹線', en: ['Hayate'], zh: '疾风号', kind: 'shinkansen', operator: 'JR東日本・JR北海道', corridor: '東北・北海道新幹線', stops: ['盛岡', '新青森', '新函館北斗'], avoidShinkansen: false },
  { ja: 'やまびこ', prefix: '新幹線', en: ['Yamabiko'], zh: '山彦号', kind: 'shinkansen', operator: 'JR東日本', corridor: '東北新幹線', stops: ['東京', '仙台', '盛岡'], avoidShinkansen: false },
  { ja: 'なすの', prefix: '新幹線', en: ['Nasuno'], zh: '那须野号', kind: 'shinkansen', operator: 'JR東日本', corridor: '東北新幹線', stops: ['東京', '宇都宮', '那須塩原'], avoidShinkansen: false },
  { ja: 'こまち', prefix: '新幹線', en: ['Komachi'], zh: '小町号', kind: 'shinkansen', operator: 'JR東日本', corridor: '秋田新幹線', stops: ['東京', '盛岡', '秋田'], avoidShinkansen: false },
  { ja: 'つばさ', prefix: '新幹線', en: ['Tsubasa'], zh: '翼号', kind: 'shinkansen', operator: 'JR東日本', corridor: '山形新幹線', stops: ['東京', '福島', '山形', '新庄'], avoidShinkansen: false },
  { ja: 'かがやき', prefix: '新幹線', en: ['Kagayaki'], zh: '光辉号', kind: 'shinkansen', operator: 'JR東日本・JR西日本', corridor: '北陸新幹線', stops: ['東京', '長野', '金沢', '敦賀'], avoidShinkansen: false },
  { ja: 'はくたか', prefix: '新幹線', en: ['Hakutaka'], zh: '白鹰号', kind: 'shinkansen', operator: 'JR東日本・JR西日本', corridor: '北陸新幹線', stops: ['東京', '金沢', '敦賀'], avoidShinkansen: false },
  { ja: 'あさま', prefix: '新幹線', en: ['Asama'], zh: '浅间号', kind: 'shinkansen', operator: 'JR東日本', corridor: '北陸新幹線', stops: ['東京', '軽井沢', '長野'], avoidShinkansen: false },
  { ja: 'つるぎ', prefix: '新幹線', en: ['Tsurugi'], zh: '剑号', kind: 'shinkansen', operator: 'JR西日本', corridor: '北陸新幹線', stops: ['富山', '金沢', '敦賀'], avoidShinkansen: false },
  { ja: 'とき', prefix: '新幹線', en: ['Toki'], zh: '朱鹭号', kind: 'shinkansen', operator: 'JR東日本', corridor: '上越新幹線', stops: ['東京', '高崎', '越後湯沢', '新潟'], avoidShinkansen: false },
  { ja: 'たにがわ', prefix: '新幹線', en: ['Tanigawa'], zh: '谷川号', kind: 'shinkansen', operator: 'JR東日本', corridor: '上越新幹線', stops: ['東京', '越後湯沢'], avoidShinkansen: false },
  { ja: 'かもめ', prefix: '新幹線', en: ['Kamome'], zh: '海鸥号', kind: 'shinkansen', operator: 'JR九州', corridor: '西九州新幹線', stops: ['武雄温泉', '長崎'], avoidShinkansen: false },

  // ==================== JR HOKKAIDO LIMITED EXPRESS ====================
  { ja: '北斗', prefix: '特急', en: ['Hokuto', 'Super Hokuto'], zh: '北斗号', kind: 'limited_express', operator: 'JR北海道', corridor: '函館・千歳・室蘭線', stops: ['札幌', '苫小牧', '函館'], avoidShinkansen: true },
  { ja: 'おおぞら', prefix: '特急', en: ['Ozora', 'Oozora', 'Super Ozora'], zh: '大空号', kind: 'limited_express', operator: 'JR北海道', corridor: '千歳・石勝・根室線', stops: ['札幌', '帯広', '釧路'], avoidShinkansen: true },
  { ja: 'とかち', prefix: '特急', en: ['Tokachi', 'Super Tokachi'], zh: '十胜号', kind: 'limited_express', operator: 'JR北海道', corridor: '千歳・石勝・根室線', stops: ['札幌', '帯広'], avoidShinkansen: true },
  { ja: 'カムイ', prefix: '特急', en: ['Kamui'], zh: '神威号', kind: 'limited_express', operator: 'JR北海道', corridor: '函館線', stops: ['札幌', '旭川'], avoidShinkansen: true },
  { ja: 'ライラック', prefix: '特急', en: ['Lilac'], zh: '紫丁香号', kind: 'limited_express', operator: 'JR北海道', corridor: '函館線', stops: ['札幌', '旭川'], avoidShinkansen: true },
  { ja: '宗谷', prefix: '特急', en: ['Soya', 'Super Soya'], zh: '宗谷号', kind: 'limited_express', operator: 'JR北海道', corridor: '函館・宗谷線', stops: ['札幌', '旭川', '稚内'], avoidShinkansen: true },
  { ja: 'サロベツ', prefix: '特急', en: ['Sarobetsu'], zh: '佐吕别号', kind: 'limited_express', operator: 'JR北海道', corridor: '宗谷線', stops: ['旭川', '稚内'], avoidShinkansen: true },
  { ja: 'オホーツク', prefix: '特急', en: ['Okhotsk'], zh: '鄂霍次克号', kind: 'limited_express', operator: 'JR北海道', corridor: '函館・石北線', stops: ['札幌', '旭川', '網走'], avoidShinkansen: true },
  { ja: '大雪', prefix: '特急', en: ['Taisetsu'], zh: '大雪号', kind: 'limited_express', operator: 'JR北海道', corridor: '石北線', stops: ['旭川', '網走'], avoidShinkansen: true },
  { ja: 'すずらん', prefix: '特急', en: ['Suzuran'], zh: '铃兰号', kind: 'limited_express', operator: 'JR北海道', corridor: '千歳・室蘭線', stops: ['札幌', '登別', '室蘭'], avoidShinkansen: true },
  { ja: '快速エアポート', prefix: 'JR', en: ['Rapid Airport', 'Airport'], zh: '快速机场号', kind: 'limited_express', operator: 'JR北海道', corridor: '千歳・函館線', stops: ['新千歳空港', '札幌', '小樽'], avoidShinkansen: true },

  // ==================== JR EAST LIMITED EXPRESS ====================
  { ja: '踊り子', prefix: '特急', en: ['Odoriko'], zh: '踊子号', kind: 'limited_express', operator: 'JR東日本・伊豆急行', corridor: '東海道・伊東・伊豆急行線', stops: ['東京', '熱海', '伊豆急下田'], avoidShinkansen: true },
  { ja: 'サフィール踊り子', prefix: '特急', en: ['Saphir Odoriko', 'Saphir'], zh: '蓝宝石踊子号', kind: 'limited_express', operator: 'JR東日本・伊豆急行', corridor: '東海道・伊東・伊豆急行線', stops: ['東京', '熱海', '伊豆急下田'], avoidShinkansen: true },
  { ja: '富士回遊', prefix: '特急', en: ['Fuji Excursion', 'Fujikaiyu', 'Fuji Kaiyu'], zh: '富士回游号', kind: 'limited_express', operator: 'JR東日本・富士山麓電気鉄道', corridor: '中央線・富士急行線', stops: ['新宿', '大月', '河口湖'], avoidShinkansen: true },
  { ja: 'あずさ', prefix: '特急', en: ['Azusa', 'Super Azusa'], zh: '梓号', kind: 'limited_express', operator: 'JR東日本', corridor: '中央・篠ノ井線', stops: ['新宿', '甲府', '松本'], avoidShinkansen: true },
  { ja: 'かいじ', prefix: '特急', en: ['Kaiji'], zh: '甲斐路号', kind: 'limited_express', operator: 'JR東日本', corridor: '中央線', stops: ['新宿', '甲府'], avoidShinkansen: true },
  { ja: '成田エクスプレス', prefix: '特急', en: ['Narita Express', 'NEX', "N'EX"], zh: '成田特快', kind: 'limited_express', operator: 'JR東日本', corridor: '成田・総武・中央線', stops: ['成田空港', '東京', '新宿'], avoidShinkansen: true },
  { ja: 'ひたち', prefix: '特急', en: ['Hitachi', 'Super Hitachi'], zh: '常陆号', kind: 'limited_express', operator: 'JR東日本', corridor: '常磐・東北線', stops: ['品川', '水戸', 'いわき', '仙台'], avoidShinkansen: true },
  { ja: 'ときわ', prefix: '特急', en: ['Tokiwa'], zh: '常磐号', kind: 'limited_express', operator: 'JR東日本', corridor: '常磐線', stops: ['品川', '水戸', '勝田'], avoidShinkansen: true },
  { ja: '草津・四万', prefix: '特急', en: ['Kusatsu Shima', 'Kusatsu', 'Shima'], zh: '草津四万号', kind: 'limited_express', operator: 'JR東日本', corridor: '高崎・吾妻線', stops: ['上野', '高崎', '長野原草津口'], avoidShinkansen: true },
  { ja: 'あかぎ', prefix: '特急', en: ['Akagi'], zh: '赤城号', kind: 'limited_express', operator: 'JR東日本', corridor: '高崎線', stops: ['上野', '高崎'], avoidShinkansen: true },
  { ja: 'しおさい', prefix: '特急', en: ['Shiosai'], zh: '潮骚号', kind: 'limited_express', operator: 'JR東日本', corridor: '総武本線', stops: ['東京', '千葉', '銚子'], avoidShinkansen: true },
  { ja: 'わかしお', prefix: '特急', en: ['Wakashio'], zh: '若潮号', kind: 'limited_express', operator: 'JR東日本', corridor: '京葉・外房線', stops: ['東京', '安房鴨川'], avoidShinkansen: true },
  { ja: 'さざなみ', prefix: '特急', en: ['Sazanami'], zh: '细浪号', kind: 'limited_express', operator: 'JR東日本', corridor: '京葉・内房線', stops: ['東京', '君津'], avoidShinkansen: true },
  { ja: '日光', prefix: '特急', en: ['Nikko', 'Spacia Nikko'], zh: '日光号', kind: 'limited_express', operator: 'JR東日本・東武鉄道', corridor: '東北線・東武日光線', stops: ['新宿', '栗橋', '東武日光'], avoidShinkansen: true },
  { ja: 'きぬがわ', prefix: '特急', en: ['Kinugawa', 'Spacia Kinugawa'], zh: '鬼怒川号', kind: 'limited_express', operator: 'JR東日本・東武鉄道', corridor: '東北線・東武鬼怒川線', stops: ['新宿', '栗橋', '鬼怒川温泉'], avoidShinkansen: true },
  { ja: 'つがる', prefix: '特急', en: ['Tsugaru', 'Super Tsugaru'], zh: '津轻号', kind: 'limited_express', operator: 'JR東日本', corridor: '奥羽線', stops: ['秋田', '弘前', '青森'], avoidShinkansen: true },
  { ja: 'いなほ', prefix: '特急', en: ['Inaho'], zh: '稻穗号', kind: 'limited_express', operator: 'JR東日本', corridor: '白新・羽越線', stops: ['新潟', '酒田', '秋田'], avoidShinkansen: true },
  { ja: 'しらゆき', prefix: '特急', en: ['Shirayuki'], zh: '白雪号', kind: 'limited_express', operator: 'JR東日本・えちごトキめき鉄道', corridor: '信越・妙高はねうまライン', stops: ['新潟', '直江津', '上越妙高'], avoidShinkansen: true },
  { ja: 'リゾートしらかみ', prefix: '快速', en: ['Resort Shirakami', 'Shirakami'], zh: '白神号观光列车', kind: 'limited_express', operator: 'JR東日本', corridor: '奥羽・五能線', stops: ['秋田', '東能代', '五所川原', '弘前', '青森'], avoidShinkansen: true },
  { ja: '湘南', prefix: '特急', en: ['Shonan'], zh: '湘南号', kind: 'limited_express', operator: 'JR東日本', corridor: '東海道線', stops: ['東京', '小田原'], avoidShinkansen: true },

  // ==================== JR CENTRAL LIMITED EXPRESS ====================
  { ja: 'ひだ', prefix: '特急', en: ['Hida', 'Wide View Hida'], zh: '飞驒号', kind: 'limited_express', operator: 'JR東海・JR西日本', corridor: '東海道・高山本線', stops: ['名古屋', '岐阜', '高山', '富山'], avoidShinkansen: true },
  { ja: 'しなの', prefix: '特急', en: ['Shinano', 'Wide View Shinano'], zh: '信浓号', kind: 'limited_express', operator: 'JR東海・JR東日本', corridor: '中央・篠ノ井・信越線', stops: ['名古屋', '松本', '長野'], avoidShinkansen: true },
  { ja: '南紀', prefix: '特急', en: ['Nanki', 'Wide View Nanki'], zh: '南纪号', kind: 'limited_express', operator: 'JR東海・伊勢鉄道', corridor: '関西・伊勢・紀勢線', stops: ['名古屋', '松阪', '紀伊勝浦'], avoidShinkansen: true },
  { ja: 'ふじかわ', prefix: '特急', en: ['Fujikawa'], zh: '富士川号', kind: 'limited_express', operator: 'JR東海', corridor: '東海道・身延線', stops: ['静岡', '富士', '甲府'], avoidShinkansen: true },
  { ja: '伊那路', prefix: '特急', en: ['Inaji'], zh: '伊那路号', kind: 'limited_express', operator: 'JR東海', corridor: '飯田線', stops: ['豊橋', '飯田'], avoidShinkansen: true },
  { ja: 'しらさぎ', prefix: '特急', en: ['Shirasagi'], zh: '白鹭号', kind: 'limited_express', operator: 'JR西日本・JR東海', corridor: '東海道・北陸線', stops: ['名古屋', '米原', '敦賀'], avoidShinkansen: true },

  // ==================== JR WEST LIMITED EXPRESS ====================
  { ja: 'サンダーバード', prefix: '特急', en: ['Thunderbird'], zh: '雷鸟号', kind: 'limited_express', operator: 'JR西日本', corridor: '東海道・湖西・北陸線', stops: ['大阪', '京都', '敦賀'], avoidShinkansen: true },
  { ja: 'はるか', prefix: '特急', en: ['Haruka', 'Kansai Airport Express'], zh: '遥号 (关空特急)', kind: 'limited_express', operator: 'JR西日本', corridor: '関西空港・阪和・東海道線', stops: ['関西空港', '新大阪', '京都'], avoidShinkansen: true },
  { ja: 'くろしお', prefix: '特急', en: ['Kuroshio', 'Panda Kuroshio'], zh: '黑潮号', kind: 'limited_express', operator: 'JR西日本', corridor: '東海道・大阪環状・阪和・紀勢線', stops: ['新大阪', '和歌山', '白浜', '新宮'], avoidShinkansen: true },
  { ja: 'きのさき', prefix: '特急', en: ['Kinosaki'], zh: '城崎号', kind: 'limited_express', operator: 'JR西日本', corridor: '山陰線', stops: ['京都', '福知山', '城崎温泉'], avoidShinkansen: true },
  { ja: 'はしだて', prefix: '特急', en: ['Hashidate'], zh: '桥立号', kind: 'limited_express', operator: 'JR西日本・京都丹後鉄道', corridor: '山陰・宮福・宮津線', stops: ['京都', '福知山', '天橋立'], avoidShinkansen: true },
  { ja: 'まいづる', prefix: '特急', en: ['Maizuru'], zh: '舞鹤号', kind: 'limited_express', operator: 'JR西日本', corridor: '山陰・舞鶴線', stops: ['京都', '綾部', '東舞鶴'], avoidShinkansen: true },
  { ja: 'こうのとり', prefix: '特急', en: ['Kounotori', 'Konotori'], zh: '东方白鹳号', kind: 'limited_express', operator: 'JR西日本', corridor: '福知山・山陰線', stops: ['新大阪', '福知山', '城崎温泉'], avoidShinkansen: true },
  { ja: 'スーパーはくと', prefix: '特急', en: ['Super Hakuto', 'Hakuto'], zh: '超级白兔号', kind: 'limited_express', operator: 'JR西日本・智頭急行', corridor: '東海道・山陽・智頭急行・因美・山陰線', stops: ['京都', '大阪', '姫路', '鳥取', '倉吉'], avoidShinkansen: true },
  { ja: 'はまかぜ', prefix: '特急', en: ['Hamakaze'], zh: '滨风号', kind: 'limited_express', operator: 'JR西日本', corridor: '東海道・山陽・播但・山陰線', stops: ['大阪', '姫路', '城崎温泉'], avoidShinkansen: true },
  { ja: 'やくも', prefix: '特急', en: ['Yakumo'], zh: '八云号', kind: 'limited_express', operator: 'JR西日本', corridor: '山陽・伯備・山陰線', stops: ['岡山', '倉敷', '米子', '松江', '出雲市'], avoidShinkansen: true },
  { ja: 'スーパーいなば', prefix: '特急', en: ['Super Inaba', 'Inaba'], zh: '超级因幡号', kind: 'limited_express', operator: 'JR西日本・智頭急行', corridor: '山陽・智頭急行・因美線', stops: ['岡山', '鳥取'], avoidShinkansen: true },
  { ja: 'スーパーおき', prefix: '特急', en: ['Super Oki', 'Oki'], zh: '超级隐岐号', kind: 'limited_express', operator: 'JR西日本', corridor: '山陰・山口線', stops: ['鳥取', '米子', '出雲市', '新山口'], avoidShinkansen: true },
  { ja: 'スーパーまつかぜ', prefix: '特急', en: ['Super Matsukaze', 'Matsukaze'], zh: '超级松风号', kind: 'limited_express', operator: 'JR西日本', corridor: '山陰線', stops: ['鳥取', '米子', '出雲市', '益田'], avoidShinkansen: true },
  { ja: '能登かがり火', prefix: '特急', en: ['Noto Kagaribi'], zh: '能登篝火号', kind: 'limited_express', operator: 'JR西日本・IRいしかわ鉄道', corridor: 'IRいしかわ・七尾線', stops: ['金沢', '和倉温泉'], avoidShinkansen: true },
  { ja: 'サンライズ出雲', prefix: '寝台特急', en: ['Sunrise Izumo', 'Sunrise Express'], zh: '日出出云号卧铺', kind: 'limited_express', operator: 'JR各社', corridor: '東海道・山陽・伯備・山陰線', stops: ['東京', '名古屋', '大阪', '岡山', '倉敷', '出雲市'], avoidShinkansen: true },
  { ja: 'サンライズ瀬戸', prefix: '寝台特急', en: ['Sunrise Seto'], zh: '日出濑户号卧铺', kind: 'limited_express', operator: 'JR各社', corridor: '東海道・山陽・瀬戸大橋・予讃線', stops: ['東京', '名古屋', '大阪', '岡山', '高松'], avoidShinkansen: true },

  // ==================== JR SHIKOKU LIMITED EXPRESS ====================
  { ja: 'しおかぜ', prefix: '特急', en: ['Shiokaze'], zh: '潮风号', kind: 'limited_express', operator: 'JR四国・JR西日本', corridor: '瀬戸大橋・予讃線', stops: ['岡山', '宇多津', '松山'], avoidShinkansen: true },
  { ja: 'いしづち', prefix: '特急', en: ['Ishizuchi'], zh: '石锤号', kind: 'limited_express', operator: 'JR四国', corridor: '予讃線', stops: ['高松', '松山'], avoidShinkansen: true },
  { ja: '南風', prefix: '特急', en: ['Nanpu', 'Nampu'], zh: '南风号', kind: 'limited_express', operator: 'JR四国・JR西日本', corridor: '瀬戸大橋・土讃線', stops: ['岡山', '琴平', '高知'], avoidShinkansen: true },
  { ja: 'しまんと', prefix: '特急', en: ['Shimanto'], zh: '四万十号', kind: 'limited_express', operator: 'JR四国', corridor: '予讃・土讃線', stops: ['高松', '高知'], avoidShinkansen: true },
  { ja: 'あしずり', prefix: '特急', en: ['Ashizuri'], zh: '足摺号', kind: 'limited_express', operator: 'JR四国・土佐くろしお鉄道', corridor: '土讃・中村線', stops: ['高知', '中村'], avoidShinkansen: true },
  { ja: 'うずしお', prefix: '特急', en: ['Uzushio'], zh: '涡潮号', kind: 'limited_express', operator: 'JR四国', corridor: '高徳線', stops: ['高松', '徳島'], avoidShinkansen: true },
  { ja: '宇和海', prefix: '特急', en: ['Uwakai'], zh: '宇和海号', kind: 'limited_express', operator: 'JR四国', corridor: '予讃線', stops: ['松山', '宇和島'], avoidShinkansen: true },
  { ja: '快速マリンライナー', prefix: 'JR', en: ['Marine Liner'], zh: '海洋快车', kind: 'limited_express', operator: 'JR四国・JR西日本', corridor: '瀬戸大橋線', stops: ['岡山', '高松'], avoidShinkansen: true },

  // ==================== JR KYUSHU LIMITED EXPRESS ====================
  { ja: 'ゆふいんの森', prefix: '特急', en: ['Yufuin no Mori', 'Yufuinnomori'], zh: '由布院之森', kind: 'limited_express', operator: 'JR九州', corridor: '鹿児島・久大・日豊線', stops: ['博多', '由布院', '別府'], avoidShinkansen: true },
  { ja: 'ゆふ', prefix: '特急', en: ['Yufu'], zh: '由布号', kind: 'limited_express', operator: 'JR九州', corridor: '鹿児島・久大線', stops: ['博多', '由布院', '大分'], avoidShinkansen: true },
  { ja: 'ソニック', prefix: '特急', en: ['Sonic'], zh: '音速号', kind: 'limited_express', operator: 'JR九州', corridor: '鹿児島・日豊線', stops: ['博多', '小倉', '別府', '大分'], avoidShinkansen: true },
  { ja: 'リレーかもめ', prefix: '特急', en: ['Relay Kamome'], zh: '接力海鸥号', kind: 'limited_express', operator: 'JR九州', corridor: '鹿児島・長崎・佐世保線', stops: ['博多', '武雄温泉'], avoidShinkansen: true },
  { ja: 'みどり', prefix: '特急', en: ['Midori'], zh: '绿号', kind: 'limited_express', operator: 'JR九州', corridor: '鹿児島・長崎・佐世保線', stops: ['博多', '佐世保'], avoidShinkansen: true },
  { ja: 'ハウステンボス', prefix: '特急', en: ['Huis Ten Bosch'], zh: '豪斯登堡号', kind: 'limited_express', operator: 'JR九州', corridor: '鹿児島・長崎・大村線', stops: ['博多', 'ハウステンボス'], avoidShinkansen: true },
  { ja: 'かささぎ', prefix: '特急', en: ['Kasasagi'], zh: '喜鹊号', kind: 'limited_express', operator: 'JR九州', corridor: '鹿児島・長崎線', stops: ['博多', '肥前鹿島'], avoidShinkansen: true },
  { ja: 'にちりん', prefix: '特急', en: ['Nichirin', 'Nichirin Seagaia'], zh: '日轮号', kind: 'limited_express', operator: 'JR九州', corridor: '日豊線', stops: ['大分', '宮崎', '宮崎空港'], avoidShinkansen: true },
  { ja: 'きりしま', prefix: '特急', en: ['Kirishima'], zh: '雾岛号', kind: 'limited_express', operator: 'JR九州', corridor: '日豊線', stops: ['宮崎', '鹿児島中央'], avoidShinkansen: true },
  { ja: 'あそぼーい！', prefix: '特急', en: ['Aso Boy', 'Asoboy'], zh: '阿苏男孩号', kind: 'limited_express', operator: 'JR九州', corridor: '豊肥線', stops: ['熊本', '阿蘇', '別府'], avoidShinkansen: true },
  { ja: '九州横断特急', prefix: '特急', en: ['Trans Kyushu', 'Kyushu Odan'], zh: '九州横断特急', kind: 'limited_express', operator: 'JR九州', corridor: '豊肥線', stops: ['熊本', '阿蘇', '別府'], avoidShinkansen: true },
  { ja: '指宿のたまて箱', prefix: '特急', en: ['Ibusuki no Tamatebako', 'Tamatebako'], zh: '指宿玉手箱号', kind: 'limited_express', operator: 'JR九州', corridor: '指宿枕崎線', stops: ['鹿児島中央', '指宿'], avoidShinkansen: true },
  { ja: 'A列車で行こう', prefix: '特急', en: ['A-Train', 'A Train'], zh: '坐A列车去吧', kind: 'limited_express', operator: 'JR九州', corridor: '鹿児島・三角線', stops: ['熊本', '三角'], avoidShinkansen: true },
  { ja: 'ふたつ星4047', prefix: '特急', en: ['Two Stars 4047', 'Futatsuboshi'], zh: '双星4047', kind: 'limited_express', operator: 'JR九州', corridor: '長崎・大村線', stops: ['武雄温泉', '長崎'], avoidShinkansen: true },
  { ja: '海幸山幸', prefix: '特急', en: ['Umisachi Yamasachi'], zh: '海幸山幸号', kind: 'limited_express', operator: 'JR九州', corridor: '日南線', stops: ['宮崎', '南郷'], avoidShinkansen: true },

  // ==================== PRIVATE RAILWAY LIMITED EXPRESS ====================
  { ja: 'スカイライナー', prefix: '京成', en: ['Skyliner', 'Keisei Skyliner'], zh: '京成电铁 Skyliner', kind: 'limited_express', operator: '京成電鉄', corridor: '成田スカイアクセス線', stops: ['成田空港', '日暮里', '京成上野'], avoidShinkansen: true },
  { ja: 'ロマンスカー', prefix: '小田急', en: ['Romancecar', 'Odakyu Romancecar', 'Hakone', 'Super Hakone'], zh: '小田急浪漫特快', kind: 'limited_express', operator: '小田急電鉄・箱根登山鉄道', corridor: '小田原線・箱根登山線', stops: ['新宿', '小田原', '箱根湯本'], avoidShinkansen: true },
  { ja: 'スペーシア X', prefix: '東武特急', en: ['Spacia X', 'Spacia'], zh: '东武 Spacia X', kind: 'limited_express', operator: '東武鉄道', corridor: '東武スカイツリーライン・日光線', stops: ['浅草', '東武日光'], avoidShinkansen: true },
  { ja: 'リバティ', prefix: '東武特急', en: ['Revaty', 'Liberty'], zh: '东武 Revaty', kind: 'limited_express', operator: '東武鉄道', corridor: '東武日光・鬼怒川線', stops: ['浅草', '下今市', '鬼怒川温泉'], avoidShinkansen: true },
  { ja: 'ラビュー', prefix: '西武特急', en: ['Laview', 'Chichibu'], zh: '西武 Laview', kind: 'limited_express', operator: '西武鉄道', corridor: '西武池袋・秩父線', stops: ['池袋', '西武秩父'], avoidShinkansen: true },
  { ja: 'ひのとり', prefix: '近鉄特急', en: ['Hinotori', 'Kintetsu Hinotori'], zh: '近铁火之鸟号', kind: 'limited_express', operator: '近畿日本鉄道', corridor: '難波・大阪・名古屋線', stops: ['大阪難波', '近鉄名古屋'], avoidShinkansen: true },
  { ja: 'しまかぜ', prefix: '近鉄特急', en: ['Shimakaze', 'Kintetsu Shimakaze'], zh: '近铁岛风号', kind: 'limited_express', operator: '近畿日本鉄道', corridor: '大阪・山田・鳥羽・志摩線', stops: ['大阪難波', '伊勢市', '賢島'], avoidShinkansen: true },
  { ja: 'あをによし', prefix: '近鉄特急', en: ['Aoniyoshi', 'Kintetsu Aoniyoshi'], zh: '近铁青丹吉号', kind: 'limited_express', operator: '近畿日本鉄道', corridor: '奈良・京都線', stops: ['大阪難波', '近鉄奈良', '京都'], avoidShinkansen: true },
  { ja: 'アーバンライナー', prefix: '近鉄特急', en: ['Urban Liner', 'UrbanLiner'], zh: '近铁城市快车', kind: 'limited_express', operator: '近畿日本鉄道', corridor: '難波・大阪・名古屋線', stops: ['大阪難波', '近鉄名古屋'], avoidShinkansen: true },
  { ja: '青の交響曲', prefix: '近鉄特急', en: ['Blue Symphony'], zh: '青之交响曲', kind: 'limited_express', operator: '近畿日本鉄道', corridor: '南大阪・吉野線', stops: ['大阪阿部野橋', '吉野'], avoidShinkansen: true },
  { ja: 'ラピート', prefix: '南海特急', en: ['Rapit', 'Rapi:t', 'Nankai Rapit'], zh: '南海电铁 Rapi:t', kind: 'limited_express', operator: '南海電気鉄道', corridor: '空港線・南海本線', stops: ['関西空港', '難波'], avoidShinkansen: true },
  { ja: 'こうや', prefix: '南海特急', en: ['Koya'], zh: '南海高野号', kind: 'limited_express', operator: '南海電気鉄道', corridor: '南海高野線', stops: ['難波', '極楽橋'], avoidShinkansen: true },
  { ja: 'ミュースカイ', prefix: '名鉄特急', en: ['uSky', 'Mu-Sky', 'MuSky', 'Myu Sky'], zh: '名铁 μSKY', kind: 'limited_express', operator: '名古屋鉄道', corridor: '空港・常滑・名古屋本線', stops: ['中部国際空港', '名鉄名古屋'], avoidShinkansen: true }
];

/**
 * Extract optional trailing train number from user input.
 * e.g. "Hida 5" -> { base: "Hida", num: "5" }
 *      "Nozomi 24" -> { base: "Nozomi", num: "24" }
 *      "Thunderbird #15" -> { base: "Thunderbird", num: "15" }
 */
export function splitTrainQuery(raw) {
  let s = String(raw || '').trim();
  // Strip parenthetical destinations like "Lilac 44 (Sapporo)"
  s = s.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  // Strip common English/Japanese service prefixes ONLY when followed by a train name (not a bare number like "Express 5")
  s = s.replace(/^(?:jr\s+)?(?:limited\s+express|ltd\.?\s*exp\.?|super\s+express|sleeper\s+limited\s+express|shinkansen|express|exp\.?|特急|寝台特急|新幹線)\s+(?=[A-Za-z\u3040-\u30ff\u3400-\u9fff])/i, '').trim();
  // Extract optional trailing train number (avoid stripping "4047" from "Two Stars 4047")
  const m = s.match(/^(.*?)\s*(?:#|No\.?\s*|第)?(\d{1,3})\s*(?:号)?$/i);
  if (m && m[1].trim().length >= 2) {
    return { base: m[1].trim(), num: m[2] };
  }
  return { base: s, num: '' };
}

/**
 * Format a matched train entry into authentic Japanese service name, preserving any number typed.
 */
export function formatJapaneseTrainName(train, num = '', includePrefix = false) {
  const core = num ? `${train.ja} ${num}号` : train.ja;
  if (includePrefix && train.prefix && !train.ja.startsWith(train.prefix)) {
    return `${train.prefix} ${core}`;
  }
  return core;
}

/**
 * Search Japanese train services by English / Romaji, Chinese, or Japanese name.
 * Returns [{ train, num, jpTrainName, jpRouteTitle, primaryEn }]
 */
export function searchTrainServices(rawQuery, { onlyCrossLine = false, limit = 16 } = {}) {
  const { base, num } = splitTrainQuery(rawQuery);
  // Strip trailing "line" / "線" / "线" so "keihin-tohoku line" or "keihin-tohoku线" matches cleanly
  const baseCleaned = base.replace(/\s*(?:line|線|线)$/i, '').trim() || base;
  const qLower = baseCleaned.toLowerCase().replace(/[\s\-:'’.]+/g, '');
  const qNorm = normalizeQuery(baseCleaned);

  const pool = onlyCrossLine && !qLower && !qNorm
    ? JAPAN_TRAINS.filter((t) => t.stops && t.stops.length >= 2)
    : JAPAN_TRAINS;
  if (!qLower && !qNorm) {
    return pool.slice(0, limit).map((train) => ({
      train,
      num: '',
      jpTrainName: formatJapaneseTrainName(train, '', false),
      jpRouteTitle: formatJapaneseTrainName(train, '', true),
      primaryEn: train.en[0]
    }));
  }

  const exact = [];
  const starts = [];
  const contains = [];

  for (const t of pool) {
    const enNorms = t.en.map((e) => e.toLowerCase().replace(/[\s\-:'’.]+/g, ''));
    const jaNorm = normalizeQuery(t.ja);
    const zhNorm = normalizeQuery(t.zh);
    const corNorm = normalizeQuery(t.corridor);

    let rank = -1;
    if (enNorms.some((e) => e === qLower) || jaNorm === qNorm || zhNorm === qNorm) {
      rank = 0;
    } else if (enNorms.some((e) => e.startsWith(qLower)) || jaNorm.startsWith(qNorm) || zhNorm.startsWith(qNorm)) {
      rank = 1;
    } else if (
      enNorms.some((e) => e.includes(qLower) || (e.length >= 4 && qLower.includes(e))) ||
      jaNorm.includes(qNorm) ||
      zhNorm.includes(qNorm) ||
      corNorm.includes(qNorm)
    ) {
      rank = 2;
    }

    if (rank >= 0) {
      const hit = {
        train: t,
        num,
        jpTrainName: formatJapaneseTrainName(t, num, false),
        jpRouteTitle: formatJapaneseTrainName(t, '', true),
        primaryEn: t.en[0]
      };
      if (rank === 0) exact.push(hit);
      else if (rank === 1) starts.push(hit);
      else contains.push(hit);
    }
  }

  return [...exact, ...starts, ...contains].slice(0, limit);
}
