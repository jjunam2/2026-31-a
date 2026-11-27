# GitHub 버전 관리 및 Cloudflare D1 / Pages 배포 안내

## 1. GitHub 저장소 연결
```bash
git init
git add .
git commit -m "덕신고 3-1 현장체험학습 신청 관리 웹앱 초기 구성"
git branch -M main
git remote add origin https://github.com/<USERNAME>/<REPO_NAME>.git
git push -u origin main
```
> `.gitignore`에 `data/`, `uploads/`, `.env*`가 포함되어 있어 학생 개인정보와 암호화 키는 GitHub에 올라가지 않습니다.

## 2. Cloudflare D1 데이터베이스 생성 및 초기화
```bash
npm install -g wrangler
wrangler login
wrangler d1 create duckshin_fieldtrip_db
```
출력된 `database_id`를 `wrangler.toml`에 입력한 뒤 스키마와 학생 25명 기초 데이터를 적용합니다:
```bash
wrangler d1 execute duckshin_fieldtrip_db --remote --file=./schema.sql
```

## 3. Cloudflare 환경 변수(Secrets) 설정
Cloudflare Dashboard > Workers & Pages > Settings > Environment Variables (Encrypted)에 아래 값을 등록합니다:
- `DATA_ENCRYPTION_KEY`: 32자리 이상 무작위 문자열 (AES-256-GCM 개인정보 암호화 키)
- `SESSION_SECRET`: 32자리 이상 무작위 문자열 (세션 서명 키)
- `TEACHER_PASSCODE`: 교사 비밀번호 (`4091` 또는 변경된 비밀번호)

## 4. Cloudflare Pages 배포
Cloudflare Dashboard에서 GitHub 저장소를 연결하고:
- Build command: `npm run build`
- Build output directory: `dist`
로 설정하면 `main` 브랜치에 Push할 때마다 자동 배포됩니다.
