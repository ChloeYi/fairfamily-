// 예시 가족: 첫 실행에서 그래프들이 비어 보이지 않도록 채우는 데모 데이터.
// 첫째는 0~16살, 둘째는 0~12살까지 나이마다 기록이 있어서 레이더·아이별
// 비교·Life graph·나이별 비교가 전부 차 보인다. 사용자가 아이나 기록을
// 하나라도 넣으면 (sample 모드 해제) 통째로 사라진다. — "예시 데이터" 라벨 필수.

const CATS = ["time", "money", "gifts", "school", "oneOnOne", "emotional", "experiences", "health"];

// [age, category, desc, amount]
const SEOA_LOGS = [
  [0, "experiences", "첫 백일 사진 촬영", 0],
  [1, "experiences", "돌잔치", 500000],
  [2, "school", "첫 어린이집 등원", 0],
  [2, "emotional", "첫 '엄마' 말하고 안아줌", 0],
  [3, "time", "매일 그림책 읽어주기", 0],
  [3, "gifts", "크리스마스 인형", 35000],
  [4, "gifts", "네발 자전거 선물", 120000],
  [4, "oneOnOne", "단둘이 동물원 데이트", 0],
  [5, "school", "한글 떼기 성공", 0],
  [5, "health", "독감 간호 사흘", 0],
  [6, "school", "초등학교 입학", 0],
  [6, "experiences", "입학 기념 가족 여행", 300000],
  [7, "school", "피아노 학원 시작", 180000],
  [7, "time", "주말마다 공원 나들이", 0],
  [8, "oneOnOne", "아빠랑 단둘이 캠핑", 0],
  [8, "gifts", "생일 롤러스케이트", 89000],
  [9, "gifts", "첫 휴대폰", 400000],
  [9, "emotional", "친구 다툼 고민 들어주기", 0],
  [10, "experiences", "가족 제주 여행", 800000],
  [10, "health", "치과 교정 상담", 50000],
  [11, "school", "영어 학원 시작", 250000],
  [11, "time", "매주 수요일 베이킹", 0],
  [12, "school", "초등학교 졸업식", 0],
  [12, "gifts", "졸업 선물 운동화", 129000],
  [13, "school", "중학교 입학", 0],
  [13, "emotional", "사춘기 고민 새벽 대화", 0],
  [14, "health", "치아 교정 시작", 500000],
  [14, "oneOnOne", "엄마랑 단둘이 전시회", 0],
  [15, "experiences", "가족 부산 여행", 400000],
  [15, "money", "용돈 인상", 50000],
  [16, "gifts", "생일 태블릿", 600000],
  [16, "time", "야식 먹으며 수다", 0],
];

const IJUN_LOGS = [
  [0, "experiences", "첫 걸음마", 0],
  [1, "experiences", "돌잔치", 500000],
  [1, "emotional", "밤새 재우며 토닥토닥", 0],
  [2, "school", "어린이집 입학", 0],
  [3, "gifts", "공룡 장난감 세트", 50000],
  [3, "time", "매일 저녁 블록놀이", 0],
  [4, "school", "태권도 시작", 150000],
  [4, "oneOnOne", "엄마랑 단둘이 수족관", 0],
  [5, "time", "자전거 타는 법 가르쳐줌", 0],
  [5, "health", "팔 골절 간호", 120000],
  [6, "school", "초등학교 입학", 0],
  [6, "gifts", "입학 선물 책가방", 98000],
  [7, "school", "축구 교실 등록", 120000],
  [7, "emotional", "경기에서 져서 위로해줌", 0],
  [8, "gifts", "생일 게임기", 350000],
  [8, "time", "주말마다 축구 연습", 0],
  [9, "experiences", "가족 제주 여행", 800000],
  [9, "oneOnOne", "아빠랑 단둘이 야구장", 0],
  [10, "school", "수영 배우기 시작", 90000],
  [11, "school", "영어 학원 시작", 250000],
  [11, "health", "시력 검사와 첫 안경", 150000],
  [12, "experiences", "생일 파티", 150000],
  [12, "time", "같이 라면 끓여 먹는 밤", 0],
];

function build(id, name, color, emoji, age, rows) {
  const logs = rows.map(([a, category, desc, amount], i) => ({
    id: `${id}-${i}`, age: a, category, desc, amount, times: 1,
  }));
  const counts = Object.fromEntries(CATS.map((k) => [k, 0]));
  let totalSpent = 0;
  logs.forEach((l) => {
    if (counts[l.category] !== undefined) counts[l.category] += 1;
    totalSpent += Number(l.amount) || 0;
  });
  return { id, name, color, emoji, age, logs, counts, totalSpent, logCount: logs.length };
}

// English sample family: same shape as the Korean one, but English names,
// English descriptions, and dollar-scale amounts (en.js renders money as $).
const MIA_LOGS = [
  [0, "experiences", "First studio photo shoot", 0],
  [1, "experiences", "First birthday party", 400],
  [2, "school", "First day of daycare", 0],
  [2, "emotional", "First 'mama' and a big hug", 0],
  [3, "time", "Bedtime stories every night", 0],
  [3, "gifts", "Christmas doll", 25],
  [4, "gifts", "First bicycle", 90],
  [4, "oneOnOne", "Zoo date, just the two of us", 0],
  [5, "school", "Learned to read", 0],
  [5, "health", "Three days of flu care", 0],
  [6, "school", "Started elementary school", 0],
  [6, "experiences", "Family trip to celebrate", 250],
  [7, "school", "Started piano lessons", 140],
  [7, "time", "Park outings every weekend", 0],
  [8, "oneOnOne", "Camping with dad, just us", 0],
  [8, "gifts", "Birthday roller skates", 70],
  [9, "gifts", "First phone", 300],
  [9, "emotional", "Listened about a friend fight", 0],
  [10, "experiences", "Family trip to Hawaii", 600],
  [10, "health", "Orthodontist consultation", 40],
  [11, "school", "Started math tutoring", 180],
  [11, "time", "Baking together every Wednesday", 0],
  [12, "school", "Elementary school graduation", 0],
  [12, "gifts", "Graduation sneakers", 95],
  [13, "school", "Started middle school", 0],
  [13, "emotional", "Late-night talk about growing up", 0],
  [14, "health", "Got braces", 400],
  [14, "oneOnOne", "Art museum with mom, just us", 0],
  [15, "experiences", "Family beach trip", 300],
  [15, "money", "Allowance raise", 40],
  [16, "gifts", "Birthday tablet", 450],
  [16, "time", "Midnight snacks and chats", 0],
];

const LEO_LOGS = [
  [0, "experiences", "First steps", 0],
  [1, "experiences", "First birthday party", 400],
  [1, "emotional", "Rocked him to sleep all night", 0],
  [2, "school", "Started daycare", 0],
  [3, "gifts", "Dinosaur toy set", 40],
  [3, "time", "Evening block play every day", 0],
  [4, "school", "Started karate", 110],
  [4, "oneOnOne", "Aquarium with mom, just us", 0],
  [5, "time", "Taught him to ride a bike", 0],
  [5, "health", "Broken arm care", 90],
  [6, "school", "Started elementary school", 0],
  [6, "gifts", "First-day backpack", 75],
  [7, "school", "Joined the soccer club", 90],
  [7, "emotional", "Comforted him after a lost game", 0],
  [8, "gifts", "Birthday game console", 280],
  [8, "time", "Soccer practice every weekend", 0],
  [9, "experiences", "Family trip to Hawaii", 600],
  [9, "oneOnOne", "Ballgame with dad, just us", 0],
  [10, "school", "Started swim lessons", 70],
  [11, "school", "Started math tutoring", 180],
  [11, "health", "Eye exam and first glasses", 120],
  [12, "experiences", "Birthday party", 120],
  [12, "time", "Late-night ramen together", 0],
];

function makeSet(defs) {
  const raw = defs.map((d) => build(...d));
  // Same scoring as useFamilyData, so the radar looks like real data would.
  const maxCount = {};
  CATS.forEach((k) => { maxCount[k] = Math.max(...raw.map((m) => m.counts[k]), 1); });
  const maxSpent = Math.max(...raw.map((m) => m.totalSpent), 1);
  const children = raw.map((c) => ({
    ...c,
    scores: Object.fromEntries(CATS.map((k) => [
      k,
      k === "money"
        ? Math.round((c.totalSpent / maxSpent) * 100)
        : Math.round((c.counts[k] / maxCount[k]) * 100),
    ])),
  }));
  // Life graph shape: children with prebuilt event lists.
  const life = {
    children: children.map((c) => ({
      id: c.id, name: c.name, color: c.color, emoji: c.emoji, age: c.age,
      events: c.logs.map((l) => ({
        age: l.age, desc: l.desc, category: l.category, amount: l.amount || 0, times: 1,
      })),
    })),
  };
  return { children, life };
}

const SETS = {
  ko: makeSet([
    ["demo-seoa", "서아", "#e8648f", "🌸", 16, SEOA_LOGS],
    ["demo-ijun", "이준", "#8c86e6", "⚡", 12, IJUN_LOGS],
  ]),
  en: makeSet([
    ["demo-mia", "Mia", "#e8648f", "🌸", 16, MIA_LOGS],
    ["demo-leo", "Leo", "#8c86e6", "⚡", 12, LEO_LOGS],
  ]),
};

export function getDemoChildren(lang) { return (SETS[lang] || SETS.en).children; }
export function getDemoLife(lang) { return (SETS[lang] || SETS.en).life; }

// Backwards-compatible Korean defaults.
export const DEMO_CHILDREN = SETS.ko.children;
export const DEMO_LIFE = SETS.ko.life;
