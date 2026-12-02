# 냉장고 재고 관리 앱

Expo + React Native + TypeScript로 만든 냉장고 재고 관리 앱입니다.
블루 `#619DC6`, 하늘색 `#A6C8E2`, 크림 `#F4F0E2`, 피치 `#F4BAA3` 팔레트와 둥근 카드 디자인을 사용합니다.

## 기능

- 물품 이름과 12종 음식 아이콘 선택.
- 달력으로 구입 날짜와 소비기한/유통기한 등록. 기한 종류를 선택할 수 있습니다.
- 목록의 **수정하기**를 눌러 날짜, 이름, 아이콘 등을 수정하고 저장하거나 취소.
- 기한이 가까운 순서로 재고 표시, 남은 날짜와 지난 기한 표시.
- AsyncStorage로 기기에 저장하여 앱을 다시 열어도 유지. 계정 간 동기화는 하지 않습니다.
- 이름/날짜 검증, 불러오기 및 저장 실패 안내. 불러오기 실패 시 기존 데이터를 덮어쓰지 않습니다.

기한은 구입 날짜와 같거나 이후여야 합니다. 이미 지난 기한도 기록할 수 있습니다.
기한 표시는 식품의 안전성을 판정하지 않으므로 포장의 보관 조건과 안내를 확인하세요.
기기 내 저장은 암호화되지 않으며, 앱 데이터 삭제 시 재고도 지워질 수 있습니다.

## 설치

Node.js LTS와 npm이 필요합니다. 현재 Expo SDK에 맞춘 의존성은 `package-lock.json`으로 고정합니다.

```powershell
cd C:\Users\loy256\utilites\home-manage-app
npm ci
```

## iPhone에서 실행

1. App Store에서 [Expo Go](https://apps.apple.com/app/expo-go/id982107779)를 설치합니다.
2. PC와 iPhone을 같은 Wi-Fi에 연결합니다.
3. [Expo 계정](https://expo.dev/signup)을 만들고, PC에서 `npx expo login`을 실행합니다.
4. iPhone의 Expo Go에도 **같은 계정**으로 로그인합니다.
5. 프로젝트 폴더에서 다음 명령을 실행합니다.

```powershell
npm start
```

6. 터미널의 QR 코드를 iPhone 카메라로 스캔하여 Expo Go로 엽니다.

Expo 명령에서 `self-signed certificate in certificate chain` 오류가 발생하면,
현재 Node.js 24에서는 Windows의 신뢰 인증서를 사용하도록 같은 PowerShell 창에서 설정한 뒤 재시도하세요.

```powershell
$env:NODE_USE_SYSTEM_CA = "1"
```

인증서 검증을 비활성화하는 설정은 사용하지 마세요.

처음 연결할 때 Windows 방화벽 안내가 나오면 신뢰하는 개인 네트워크에서만 Node.js 접근을 허용하세요.
종료하려면 터미널에서 `Ctrl+C`를 누릅니다.

Windows에서는 iOS 시뮬레이터와 로컬 iOS 빌드를 실행할 수 없습니다.
`npm run ios`는 Mac의 시뮬레이터용 명령입니다. 여기서는 `npm start`와 실제 iPhone을 사용하세요.
Expo Go는 초기 개발용이며, 커스텀 네이티브 기능이나 실제 배포에는 별도 development/production build가 필요합니다.

## 개발 및 확인

- [App.tsx](./App.tsx): 등록 및 수정 화면, 재고 목록, 기기 내 저장 연결.
- [src/DatePicker.tsx](./src/DatePicker.tsx): 모바일과 웹에서 동일하게 동작하는 달력 선택 모달.
- [src/inventory.ts](./src/inventory.ts): 날짜 검증, 재고 변경 및 저장 데이터 검증.
- [src/theme.ts](./src/theme.ts): UI 색상 팔레트.
- [app.json](./app.json): 앱 이름, 아이콘 등 Expo 설정.
- [tsconfig.json](./tsconfig.json): Expo 권장 설정을 상속하며 strict 타입 검사를 사용합니다.

```powershell
npm run typecheck
npm run lint
npm test
npx expo-doctor
```

새 라이브러리는 SDK 호환 버전을 선택하는 `npx expo install 패키지명`으로 설치하세요.
TypeScript는 Metro가 변환하므로 별도 `tsc` 출력 빌드 대신 `tsc --noEmit`으로 검사합니다.

## 웹 배포: Netlify Drop

Expo Go 없이 iPhone의 Safari에서 공개 링크로 사용할 수 있습니다.
화면은 `web.output: "single"` SPA로 배포됩니다. Netlify 배포에서는 웹 푸시를 위한 Functions도 함께 올릴 수 있습니다.

```powershell
cd C:\Users\loy256\utilites\home-manage-app
$env:NODE_USE_SYSTEM_CA = "1"
npm run build:web
```

1. [Netlify Drop](https://app.netlify.com/drop)에 접속합니다.
2. 지속적으로 배포를 관리하려면 본인의 Netlify 계정으로 로그인하세요.
3. 프로젝트의 **dist 폴더**를 드롭 영역에 끌어다 놓습니다.
   이 폴더 바로 안에 `index.html`이 있어야 합니다.
   프로젝트 전체나 `node_modules`를 업로드하지 마세요.
4. 제공된 HTTPS 주소를 iPhone Safari에서 엽니다. PC를 계속 켜둘 필요는 없습니다.
5. Safari의 공유 메뉴에서 **홈 화면에 추가**를 선택할 수 있습니다.
   최초 접속과 새로고침에는 인터넷이 필요합니다.

준비된 `fridge-friends-web.zip`을 사용할 때는 먼저 압축을 풀고,
그 안의 `dist` 폴더를 업로드하세요. Netlify Drop에는 ZIP 대신 폴더를 드롭합니다.
아직 업로드하지 않았다면 로컬 빌드만 완료된 상태이며 공개 사이트는 생성되지 않습니다.

배포 전에 로컬에서 배포용 파일을 확인하려면:

```powershell
npm run preview:web
```

출력된 localhost 주소에 접속하세요. 이것은 로컬 검증용이며 외부 공개 링크가 아닙니다.

수정 후에는 다시 `npm run build:web`을 실행하고,
Netlify의 **기존 프로젝트** 배포 영역에 새 `dist` 폴더를 업로드하세요.
같은 사이트 주소를 유지해야 기존 브라우저 재고를 계속 사용할 수 있습니다.
다른 주소, 다른 브라우저 또는 다른 기기에서는 재고가 공유되지 않습니다.
Safari의 사이트 데이터 삭제나 브라우저 정책에 따라 로컬 재고가 지워질 수 있습니다.
기본적으로 재고는 각 브라우저에 저장됩니다. 알림을 켠 기기의 식품 이름, 기한, 푸시 구독 정보는 알림 발송을 위해 Netlify에 저장됩니다.

## 공유 냉장고 초대

앱의 **공유하기** 탭에서 초대 링크를 만들면 현재 목록을 공유 냉장고로 복사합니다. 링크를 연 사람은 같은 목록에 참여하며, 변경 내용은 약 5초 간격으로 동기화됩니다. 링크를 가진 사람은 목록을 확인하고 수정할 수 있으므로 초대할 사람에게만 전달하세요. 공유를 만든 기기에서는 링크를 폐기할 수 있고, 참여자는 자기 기기에서 나갈 수 있습니다.

공유 기능은 `netlify/functions/shared-fridge.mts` 서버 함수를 사용하므로 **Netlify Drop에 정적 폴더만 올린 배포에서는 동작하지 않습니다.** Netlify에서 이 저장소를 Git 저장소로 연결해 함수와 함께 배포해야 합니다. 네이티브 앱에서도 공유하려면 빌드 전에 `.env`에 `EXPO_PUBLIC_SITE_URL=https://내-사이트-주소`를 설정해야 합니다. 계정 없이 비밀 초대 토큰을 권한으로 사용하므로, 링크가 전달된 누구나 목록에 접근할 수 있습니다.

## iPhone 홈 화면 알림

기한 알림은 **기한 3일 전과 당일 오전 9시**를 기준으로 예약됩니다. iPhone에서는 Safari로 사이트를 연 다음 **공유 → 홈 화면에 추가**를 누르고, 홈 화면 아이콘으로 앱을 열어 목록 탭에서 알림을 켜세요. 알림 권한 요청을 허용해야 합니다. iOS/iPadOS 16.4 이상이 필요합니다.

알림을 보내려면 정적 파일만 올리는 Netlify Drop 배포 대신, 이 저장소를 Netlify 사이트에 Git 저장소로 연결해야 합니다. `netlify.toml`이 웹 빌드와 Functions 경로를 설정합니다. 기존 사이트를 유지하려면 Netlify에서 그 사이트에 저장소를 연결하고, 빌드 명령을 `npm run build:web`, publish 디렉터리를 `dist`로 둡니다.

Netlify 사이트의 **Environment variables**에 다음 값을 설정하세요. VAPID 키는 프로젝트에 저장하거나 공개 저장소에 올리지 마세요.

```text
VAPID_PUBLIC_KEY=<공개 키>
VAPID_PRIVATE_KEY=<비밀 키>
VAPID_SUBJECT=mailto:<관리자 이메일>
```

키 쌍은 프로젝트 폴더에서 아래 명령으로 만들 수 있습니다. 출력된 공개 키와 비밀 키를 각각 Netlify 환경 변수에 복사하세요.

```powershell
npx web-push generate-vapid-keys
```

환경 변수를 저장한 뒤 사이트를 다시 배포하세요. 예약 함수는 매시간 실행되며, 기기별 현지 시각이 오전 9시인 실행에서 알림을 발송하므로 실제 도착 시각은 예약 시각보다 최대 약 한 시간 늦을 수 있습니다. 예약 함수는 Netlify의 게시된 배포에서 실행됩니다.

이메일이나 계정 없이 기기별 임의 식별자로 알림 구독을 저장합니다. 웹 푸시는 앱이 닫혀 있어도 받을 수 있지만, 사이트를 홈 화면에 설치하고 알림 권한을 허용해야 합니다. 브라우저 사이트 데이터를 지우면 푸시 구독을 다시 설정해야 합니다.

## 주의 사항

- `npm run web`으로 브라우저에서도 화면과 등록/수정 흐름을 확인할 수 있습니다.
  웹 데이터는 해당 브라우저에 저장되며 iPhone의 데이터와 공유되지 않습니다.
- 설치 시 Expo의 간접 의존성에서 npm audit 경고가 보고되었습니다.
  `npm audit fix --force`는 Expo를 이전 SDK로 바꿀 수 있으므로 실행하지 않았습니다.
  SDK 업데이트 시 `npm audit`과 `npx expo-doctor`를 함께 확인하세요.

공식 안내: [Expo 개발 시작](https://docs.expo.dev/get-started/start-developing/).
