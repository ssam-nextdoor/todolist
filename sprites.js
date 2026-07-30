/* 8-bit pixel sprites for routine status */
const SPRITE_LABELS = {
  fail: 'FAIL — 몬스터가 비웃는다...',
  partial: 'PART — 동메달 획득!',
  complete: 'CLEAR — 보물상자!',
  battle: 'BATTLE — 전투 중!'
};

const PIXEL_SPRITES = {
  fail: `<svg class="pixel-icon" viewBox="0 0 16 16" width="20" height="20" shape-rendering="crispEdges" aria-hidden="true">
    <rect x="2" y="7" width="12" height="7" fill="#5a8a32"/>
    <rect x="3" y="5" width="10" height="2" fill="#7cb342"/>
    <rect x="4" y="4" width="8" height="1" fill="#8bc34a"/>
    <rect x="4" y="8" width="3" height="3" fill="#fff"/>
    <rect x="9" y="8" width="3" height="3" fill="#fff"/>
    <rect x="5" y="9" width="1" height="2" fill="#111"/>
    <rect x="10" y="9" width="1" height="2" fill="#111"/>
    <rect x="5" y="12" width="6" height="1" fill="#311"/>
    <rect x="4" y="13" width="2" height="1" fill="#fff"/>
    <rect x="10" y="13" width="2" height="1" fill="#fff"/>
    <rect x="1" y="9" width="1" height="2" fill="#444"/>
    <rect x="14" y="9" width="1" height="2" fill="#444"/>
  </svg>`,

  partial: `<svg class="pixel-icon" viewBox="0 0 16 16" width="20" height="20" shape-rendering="crispEdges" aria-hidden="true">
    <rect x="6" y="1" width="4" height="2" fill="#cd7f32"/>
    <rect x="5" y="3" width="6" height="1" fill="#cd7f32"/>
    <rect x="4" y="4" width="8" height="7" fill="#e8a020"/>
    <rect x="5" y="5" width="6" height="5" fill="#ffcc44"/>
    <rect x="6" y="6" width="4" height="3" fill="#ffe066"/>
    <rect x="7" y="7" width="2" height="1" fill="#fff"/>
    <rect x="7" y="11" width="2" height="3" fill="#cd7f32"/>
    <rect x="5" y="14" width="6" height="1" fill="#cd7f32"/>
    <rect x="4" y="13" width="1" height="2" fill="#a0522d"/>
    <rect x="11" y="13" width="1" height="2" fill="#a0522d"/>
  </svg>`,

  complete: `<svg class="pixel-icon" viewBox="0 0 16 16" width="20" height="20" shape-rendering="crispEdges" aria-hidden="true">
    <rect x="3" y="6" width="10" height="7" fill="#8b4513"/>
    <rect x="2" y="5" width="12" height="1" fill="#a0522d"/>
    <rect x="4" y="4" width="8" height="1" fill="#cd853f"/>
    <rect x="5" y="3" width="6" height="1" fill="#deb887"/>
    <rect x="6" y="8" width="4" height="3" fill="#ffd700"/>
    <rect x="7" y="9" width="2" height="1" fill="#ffec8b"/>
    <rect x="1" y="7" width="1" height="4" fill="#6b3410"/>
    <rect x="14" y="7" width="1" height="4" fill="#6b3410"/>
    <rect x="3" y="13" width="2" height="1" fill="#ffd700"/>
    <rect x="11" y="13" width="2" height="1" fill="#ffd700"/>
    <rect x="7" y="2" width="2" height="1" fill="#ffd700"/>
  </svg>`,

  battle: `<svg class="pixel-icon" viewBox="0 0 16 16" width="20" height="20" shape-rendering="crispEdges" aria-hidden="true">
    <rect x="1" y="2" width="2" height="2" fill="#ccc"/>
    <rect x="2" y="1" width="1" height="1" fill="#fff"/>
    <rect x="3" y="3" width="2" height="2" fill="#aaa"/>
    <rect x="4" y="5" width="2" height="2" fill="#888"/>
    <rect x="5" y="7" width="2" height="2" fill="#666"/>
    <rect x="6" y="9" width="2" height="2" fill="#888"/>
    <rect x="7" y="11" width="2" height="2" fill="#aaa"/>
    <rect x="8" y="13" width="2" height="2" fill="#ccc"/>
    <rect x="13" y="2" width="2" height="2" fill="#ccc"/>
    <rect x="12" y="1" width="1" height="1" fill="#fff"/>
    <rect x="11" y="3" width="2" height="2" fill="#aaa"/>
    <rect x="10" y="5" width="2" height="2" fill="#888"/>
    <rect x="9" y="7" width="2" height="2" fill="#666"/>
    <rect x="8" y="9" width="2" height="2" fill="#888"/>
    <rect x="7" y="7" width="2" height="2" fill="#ff4444"/>
    <rect x="6" y="6" width="4" height="4" fill="#ff6666"/>
    <rect x="7" y="7" width="2" height="2" fill="#ffaaaa"/>
  </svg>`
};

function spriteHtml(type) {
  if (!type || !PIXEL_SPRITES[type]) return '';
  return `<span class="routine-sprite" title="${SPRITE_LABELS[type]}">${PIXEL_SPRITES[type]}</span>`;
}
