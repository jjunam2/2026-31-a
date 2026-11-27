export interface InitialStudentRecord {
  number: number;
  name: string;
  email: string;
  round1: number;
  round2: number;
  round3: number;
  round4: number;
  usedDays: number;
  remainingDays: number;
}

export const TEACHER_ACCOUNT = {
  email: 'junam2@duckshin.net',
  name: '정주남 선생님',
  role: 'teacher' as const,
};

export const INITIAL_STUDENTS: InitialStudentRecord[] = [
  { number: 1, name: '금별', email: 'hd3101@duckshin.net', round1: 3, round2: 3, round3: 0, round4: 0, usedDays: 6, remainingDays: 13 },
  { number: 2, name: '김서빈', email: 'hd3102@duckshin.net', round1: 4, round2: 2, round3: 3, round4: 0, usedDays: 9, remainingDays: 10 },
  { number: 3, name: '박정현', email: 'hd3103@duckshin.net', round1: 1, round2: 5, round3: 0, round4: 0, usedDays: 6, remainingDays: 13 },
  { number: 4, name: '박지원', email: 'hd3104@duckshin.net', round1: 2, round2: 0, round3: 0, round4: 0, usedDays: 2, remainingDays: 17 },
  { number: 5, name: '이영롱', email: 'hd3105@duckshin.net', round1: 1, round2: 0, round3: 0, round4: 0, usedDays: 1, remainingDays: 18 },
  { number: 6, name: '이지윤', email: 'hd3106@duckshin.net', round1: 3, round2: 0, round3: 0, round4: 0, usedDays: 3, remainingDays: 16 },
  { number: 7, name: '이효림', email: 'hd3107@duckshin.net', round1: 3, round2: 2, round3: 0, round4: 0, usedDays: 5, remainingDays: 14 },
  { number: 8, name: '정주은', email: 'hd3108@duckshin.net', round1: 2, round2: 0, round3: 0, round4: 0, usedDays: 2, remainingDays: 17 },
  { number: 9, name: '최지우', email: 'hd3109@duckshin.net', round1: 1, round2: 2, round3: 0, round4: 0, usedDays: 3, remainingDays: 16 },
  { number: 10, name: '김민규', email: 'hd3110@duckshin.net', round1: 5, round2: 0, round3: 0, round4: 0, usedDays: 5, remainingDays: 14 },
  { number: 11, name: '김승연', email: 'hd3111@duckshin.net', round1: 5, round2: 0, round3: 0, round4: 0, usedDays: 5, remainingDays: 14 },
  { number: 12, name: '김준환', email: 'hd3112@duckshin.net', round1: 3, round2: 3, round3: 0, round4: 0, usedDays: 6, remainingDays: 13 },
  { number: 13, name: '김지웅', email: 'hd3113@duckshin.net', round1: 10, round2: 3, round3: 0, round4: 0, usedDays: 13, remainingDays: 6 },
  { number: 14, name: '김태환', email: 'hd3114@duckshin.net', round1: 3, round2: 1, round3: 0, round4: 0, usedDays: 4, remainingDays: 15 },
  { number: 15, name: '서지후', email: 'hd3115@duckshin.net', round1: 0, round2: 0, round3: 0, round4: 0, usedDays: 0, remainingDays: 19 },
  { number: 16, name: '신재훈', email: 'hd3116@duckshin.net', round1: 3, round2: 2, round3: 0, round4: 0, usedDays: 5, remainingDays: 14 },
  { number: 17, name: '신제윤', email: 'hd3117@duckshin.net', round1: 3, round2: 3, round3: 0, round4: 0, usedDays: 6, remainingDays: 13 },
  { number: 18, name: '신희찬', email: 'hd3118@duckshin.net', round1: 0, round2: 0, round3: 0, round4: 0, usedDays: 0, remainingDays: 19 },
  { number: 19, name: '안주영', email: 'hd3119@duckshin.net', round1: 3, round2: 2, round3: 0, round4: 0, usedDays: 5, remainingDays: 14 },
  { number: 20, name: '이동현', email: 'hd3120@duckshin.net', round1: 1, round2: 1, round3: 2, round4: 0, usedDays: 4, remainingDays: 15 },
  { number: 21, name: '이성권', email: 'hd3121@duckshin.net', round1: 4, round2: 3, round3: 0, round4: 0, usedDays: 7, remainingDays: 12 },
  { number: 22, name: '이재이', email: 'hd3122@duckshin.net', round1: 0, round2: 0, round3: 0, round4: 0, usedDays: 0, remainingDays: 19 },
  { number: 23, name: '임준모', email: 'hd3123@duckshin.net', round1: 1, round2: 5, round3: 0, round4: 0, usedDays: 6, remainingDays: 13 },
  { number: 24, name: '장주원', email: 'hd3124@duckshin.net', round1: 3, round2: 0, round3: 0, round4: 0, usedDays: 3, remainingDays: 16 },
  { number: 25, name: '정규연', email: 'hd3125@duckshin.net', round1: 5, round2: 0, round3: 0, round4: 0, usedDays: 5, remainingDays: 14 },
];
