/**
 * Firebase Realtime Database 설정
 *
 * 1. https://console.firebase.google.com 에서 무료 프로젝트 생성
 * 2. Realtime Database 만들기 (테스트 모드로 시작 가능)
 * 3. 프로젝트 설정 > 일반 > 내 앱 > 웹 앱 추가
 * 4. 아래 firebaseConfig 객체에 발급된 값을 붙여넣기
 *
 * databaseURL 예: https://YOUR-PROJECT-default-rtdb.firebaseio.com
 */
const firebaseConfig = {
  apiKey: 'YOUR_API_KEY',
  authDomain: 'YOUR_PROJECT.firebaseapp.com',
  databaseURL: 'https://YOUR_PROJECT-default-rtdb.firebaseio.com',
  projectId: 'YOUR_PROJECT',
  storageBucket: 'YOUR_PROJECT.appspot.com',
  messagingSenderId: '000000000000',
  appId: '1:000000000000:web:0000000000000000000000'
};
