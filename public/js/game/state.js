
"use strict";

import {
  getClass,
  createPlayer,
  getPassiveEffects,
  getPassive,
  getPassiveLevel,
  getBasicAttackRatios,
  INITIAL_PASSIVE_POINTS,
  MAX_PASSIVE_LEVEL
} from "./class.js";

import {
  createEnemy,
  MONSTERS,
  calculateEnemySpd,
  calculateEnemyCrit,
  ENEMY_GROWTH
} from "./enemy.js";

import {
  ITEM_CONFIG,
  createInitialItems,
  getItemEffects,
  getOwnedItems,
  getFloorItemBonuses,
  isValidItems
} from "./item.js";


// ==================== 게임 기본 설정 ====================

export const MAX_FLOOR = Infinity;
export const MAX_STAT_REROLLS = 3;
export const SAVE_VERSION = 3;


// ==================== 저장 설정 ====================

const SAVE_CONFIG = Object.freeze({
  maxAttempts: 2,
  retryDelay: 500
});


// ==================== 전투 설정 ====================

export const COMBAT_CONFIG = Object.freeze({

  lowHpThreshold: 0.33,

  baseCritMultiplier: 1.6,
  minCritMultiplier: 1.0,

  minSpd: 0.1,
  maxSpd: 7.14,

  tickInterval: 20,

  playerDamageRandomMin: 0.94,
  playerDamageRandomMax: 1.0,

  enemyDamageRandomMin: 0.88,
  enemyDamageRandomMax: 1.0,

  maxDamageReduction: Infinity,

  // 기존 외부 모듈 호환용
  apScale: 100

});


// ==================== 공통 수치 연산 ====================

function floorValue(value) {
  return Math.floor(value + 1e-9);
}


// ==================== 기존 주문력 점감 함수 ====================

// 외부 모듈 호환을 위해 유지.
// 신규 클래스 패시브 연산에서는 사용하지 않음.

export function apScaling(ap) {
  return ap / (ap + COMBAT_CONFIG.apScale);
}


// ==================== 게임 초기 상태 ====================

export function createInitialState() {

  return {

    version: SAVE_VERSION,

    phase: "setup",

    floor: 1,

    classKey: null,

    player: null,

    enemy: null,

    gold: 0,

    passivePoints: 0,

    passives: {},

    items: createInitialItems(),

    leaderboardSnapshot: null,

    rewards: [],

    rerollCount: 0,

    timer: null,

    lastPlayerAttack: 0,

    lastEnemyAttack: 0,

    statRerollCount: 0,

    // 관리자 전용 임시 능력치
    adminBaseCritMultiplier: null

  };

}


export const state = createInitialState();


// ==================== 게임 상태 초기화 ====================

export function resetState() {

  if (state.timer !== null) {
    clearInterval(state.timer);
  }

  Object.assign(
    state,
    createInitialState()
  );

  return state;

}


// ==================== 새로운 도전 생성 ====================

export function startNewRun(classKey) {

  if (state.phase !== "setup") {
    return false;
  }

  getClass(classKey);

  resetState();

  state.classKey = classKey;
  state.player = createPlayer(classKey);
  state.statRerollCount = 0;
  state.phase = "rolling";

  return state;

}


// ==================== 초기 스탯 리롤 ====================

export function canRerollStats() {

  return (
    state.phase === "rolling" &&
    state.statRerollCount < MAX_STAT_REROLLS
  );

}


export function rerollStats() {

  if (!canRerollStats()) {
    return false;
  }

  state.player = createPlayer(state.classKey);

  state.adminBaseCritMultiplier = null;

  state.statRerollCount++;

  return true;

}


// ==================== 초기 스탯 확정 ====================

export function confirmStats() {

  if (
    state.phase !== "rolling" ||
    !state.player
  ) {
    return false;
  }

  // 첫 전투 이전 초기 패시브 포인트 지급

  state.passivePoints = INITIAL_PASSIVE_POINTS;

  state.phase = "passiveSetup";

  return true;

}


// ==================== 첫 전투 시작 ====================

export function beginFirstCombat() {

  if (
    state.phase !== "passiveSetup" ||
    !state.player ||
    !state.classKey ||
    state.player.hp <= 0 ||
    state.passivePoints !== 0
  ) {
    return false;
  }

  state.enemy = createEnemy(state.floor);

  state.lastPlayerAttack = 0;
  state.lastEnemyAttack = 0;

  state.phase = "combat";

  return true;

}


// ==================== 플레이어 패시브 효과 ====================

export function getPlayerPassiveEffects(
  gameState = state
) {

  return getPassiveEffects(
    gameState.classKey,
    gameState.passives
  );

}


// ==================== 최대 생명력 계산 ====================

// 서버 routes/save.js에서도 직접 참조하는 공통 계산 함수.
//
// 아이템 및 패시브 효과 변경 시
// 서버와 클라이언트에 동일한 계산식이 적용된다.

export function getMaxHp(gameState = state) {

  if (!gameState.player) {
    return 0;
  }

  const baseHp = gameState.player.base.hp;

  const passives = getPlayerPassiveEffects(gameState);

  const items = getItemEffects(gameState.items);

  const floorBonus = getFloorItemBonuses(
    gameState.items,
    gameState.floor
  );


  // 최대 생명력 증가 및 감소 합연산

  const hpMultiplier =
    1 +
    passives.percentHp +
    items.percentHp -
    items.percentHpPenalty;


  // 최대 생명력 소진

  if (hpMultiplier <= 0) {
    return 0;
  }

  return Math.max(
    0,
    floorValue(
      (baseHp + floorBonus.hp) *
      hpMultiplier *
      items.crownPrimary
    )
  );

}


// ==================== 최대 생명력 변경 ====================

export function syncPlayerHp(
  beforeMaxHp,
  gameState = state
) {

  if (!gameState.player) {
    return false;
  }

  const afterMaxHp = getMaxHp(gameState);


  // 최대 생명력 소진 시 즉사
  // 불사의 증표 미발동

  if (afterMaxHp <= 0) {

    gameState.player.hp = 0;

    gameState.phase = "dead";

    return false;

  }

  const hpGrowth = Math.max(
    0,
    afterMaxHp - beforeMaxHp
  );

  gameState.player.hp = Math.min(
    afterMaxHp,
    gameState.player.hp + hpGrowth
  );

  return true;

}


// ==================== 플레이어 최종 능력치 ====================

export function getPlayerStats(
  gameState = state
) {

  if (!gameState.player) {
    return null;
  }

  const base = gameState.player.base;

  const items = getItemEffects(gameState.items);

  const passives = getPlayerPassiveEffects(gameState);

  const ratios = getBasicAttackRatios(
    gameState.classKey
  );

  const floorBonus = getFloorItemBonuses(
    gameState.items,
    gameState.floor
  );


  // ==================== 오만의 왕관 ====================

  const crownPrimary = items.crownPrimary;

  const crownSecondary = items.crownSecondary;

  const crownCritical = items.crownCritical;


  // ==================== 최대 생명력 ====================

  const hp = getMaxHp(gameState);


  // ==================== 현재 생명력 비율 ====================

  const hpRatio =
    hp > 0
      ? gameState.player.hp / hp
      : 0;


  // 특수 아이템 저체력 판정

  const isLowHp =
    hp > 0 &&
    hpRatio <= COMBAT_CONFIG.lowHpThreshold;


  // 광전사의 투지

  const isBerserk =
    hp > 0 &&
    passives.berserkHpThreshold > 0 &&
    hpRatio <= passives.berserkHpThreshold;


  // 최후의 일격

  const isLastStrike =
    hp > 0 &&
    passives.lastStrikeHpThreshold > 0 &&
    hpRatio <= passives.lastStrikeHpThreshold;


  // ==================== 공격력 증가 및 감소 ====================

  const atkMultiplier = Math.max(
    0,
    1 +
    passives.percentAtk +
    items.percentAtk -
    passives.percentAtkPenalty -
    (items.percentAtkPenalty ?? 0)
  );


  // 마력 전환 이전 공격력
  // 부러진 마검의 변환 기준으로 사용

  const rawAtk = Math.max(
    0,
    (
      base.atk +
      floorBonus.atk +
      passives.flatAtk
    ) *
    atkMultiplier
  );


  // ==================== 부러진 마검 ====================

  // 마력 전환으로 얻은 공격력을 다시 주문력으로
  // 변환하지 않음. 순환 연산 방지.

  const atkToApConversion = Math.min(
    1,
    Math.max(
      0,
      items.atkToApConversion ?? 0
    )
  );

  const convertedAtk =
    rawAtk * atkToApConversion;

  const convertedAp =
    convertedAtk * 1.5;

  const remainingAtk = Math.max(
    0,
    rawAtk - convertedAtk
  );


  // ==================== 주문력 ====================

  const apMultiplier = Math.max(
    0,
    1 +
    passives.percentAp +
    items.percentAp -
    passives.percentApPenalty -
    (items.percentApPenalty ?? 0)
  );

  const ap = Math.max(
    0,
    floorValue(
      (
        base.ap +
        (floorBonus.ap ?? 0) +
        convertedAp
      ) *
      apMultiplier *
      crownPrimary
    )
  );


  // ==================== 마력 전환 ====================

  const convertedPassiveAtk =
    ap *
    passives.apToAtkRatio *
    atkMultiplier;


  // ==================== 최종 공격력 ====================

  const atk = Math.max(
    0,
    floorValue(
      (
        remainingAtk +
        convertedPassiveAtk
      ) *
      crownPrimary
    )
  );


  // ==================== 최대 공격 속도 ====================

  const maxSpd = Math.max(
    COMBAT_CONFIG.minSpd,
    COMBAT_CONFIG.maxSpd -
    passives.maxSpdPenalty
  );


  // ==================== 공격 속도 ====================

  const rawSpd =
    (
      base.spd +
      items.flatSpd +
      passives.flatSpd +
      ap * passives.apSpdBonus -
      items.flatSpdPenalty
    ) *
    (
      1 +
      items.percentSpd -
      items.percentSpdPenalty
    ) *
    crownSecondary;

  const spd = Math.min(
    maxSpd,
    Math.max(
      COMBAT_CONFIG.minSpd,
      rawSpd
    )
  );


  // ==================== 적 저체력 판정 ====================

  // 사냥하는 말벌

  const isEnemyLowHp =
    !!gameState.enemy &&
    gameState.enemy.maxHp > 0 &&
    gameState.enemy.currentHp > 0 &&
    gameState.enemy.currentHp /
    gameState.enemy.maxHp <=
    ITEM_CONFIG.huntingHpRatio;

  const lowEnemyHpCritBonus =
    isEnemyLowHp
      ? items.lowEnemyHpCritBonus
      : 0;


  // ==================== 최후의 일격 ====================

  const lowHpCritBonus =
    isLastStrike
      ? passives.lowHpCritBonus
      : 0;

  const lowHpCritDamageBonus =
    isLastStrike
      ? passives.lowHpCritDamageBonus
      : 0;


  // ==================== 치명타 확률 ====================

  const crit = Math.min(
    1,
    Math.max(
      0,
      (
        base.crit +
        items.crit +
        passives.flatCrit +
        ap * passives.apCritBonus +
        lowEnemyHpCritBonus +
        lowHpCritBonus -
        items.critPenalty -
        passives.critPenalty
      ) *
      crownCritical
    )
  );


  // ==================== 기본 치명타 피해 배율 ====================

  const adminCritMultiplier =
    gameState.adminBaseCritMultiplier;

  const baseCritMultiplier =
    isAdmin() &&
    Number.isFinite(adminCritMultiplier) &&
    adminCritMultiplier >= 1
      ? adminCritMultiplier
      : COMBAT_CONFIG.baseCritMultiplier;


  // ==================== 최종 치명타 피해 배율 ====================

  const critMultiplier = Math.max(
    COMBAT_CONFIG.minCritMultiplier,
    (
      baseCritMultiplier +
      passives.critDamageBonus +
      items.critDamageBonus +
      lowHpCritDamageBonus -
      passives.critDamagePenalty -
      items.critDamagePenalty
    ) *
    crownCritical
  );


  // ==================== 비율 피해 감소 ====================

  const damageReduction = Math.max(
    0,
    items.damageReduction
  );


  // ==================== 특수 아이템 피해 증감 ====================

  const damageBonus = items.damageBonus;

  const damagePenalty = items.damagePenalty;


  // 광전사의 심장

  const lowHpDamageBonus =
    isLowHp
      ? items.lowHpDamageBonus
      : 0;


  // 순결의 방패

  const fullHpDamageReduction =
    hp > 0 &&
    gameState.player.hp >= hp
      ? items.fullHpDamageReduction
      : 0;


  // 수호자의 부적

  const criticalDamageReduction =
    items.criticalDamageReduction;


  // ==================== 수호자의 망토 ====================

  const guardChance = Math.min(
    1,
    Math.max(
      0,
      items.guardChance
    )
  );

  const guardDamageReduction =
    ITEM_CONFIG.guardDamageReduction;


  // ==================== 도적 : 연격 ====================

  const extraAttackChance = Math.min(
    1,
    Math.max(
      0,
      passives.extraAttackChance
    )
  );


  // ==================== 전사 : 응징 ====================

  const counterDamage = Math.max(
    0,
    floorValue(
      passives.counterBaseDamage +
      hp * passives.counterHpRatio +
      ap * passives.counterApRatio
    )
  );


  // ==================== 전사 : 불굴의 의지 ====================

  const indomitableDamageRatio = Math.max(
    0,
    (
      ap / Math.max(1, atk)
    ) *
    passives.indomitableDamageRatio
  );

  const indomitableBaseReduction = Math.max(
    0,
    passives.indomitableBaseReduction
  );

  const indomitableReductionCap = Math.max(
    0,
    floorValue(
      hp *
      passives.indomitableHpCapRatio
    )
  );


  // ==================== 전사 : 광전사의 투지 ====================

  const lowHpBasicAttackDamageBonus =
    isBerserk
      ? passives.lowHpBasicAttackDamageBonus
      : 0;

  const berserkFlatDamageReduction =
    isBerserk
      ? Math.max(
          0,
          floorValue(
            Math.min(
              atk *
              passives.lowHpAtkDamageReduction,

              hp *
              passives.lowHpDamageReductionCap
            )
          )
        )
      : 0;


  // ==================== 기본 공격 피해 ====================

  // 전사   : ATK 100%
  // 도적   : ATK 60%
  // 마법사 : ATK 40% + AP 20%

  const rawBasicAttackDamage =
    atk * ratios.atkRatio +
    ap * ratios.apRatio;


  // 전투 숙련 및 광전사의 투지

  const basicAttackMultiplier = Math.max(
    0,
    1 +
    passives.basicAttackDamageBonus +
    lowHpBasicAttackDamageBonus
  );

  const basicAttackDamage = Math.max(
    0,
    rawBasicAttackDamage *
    basicAttackMultiplier
  );


  // ==================== 기존 추가 피해 호환 ====================

  const attackExtraDamage = 0;


  // ==================== 마법사 : 마력 폭발 ====================

  const magicBurstHits =
    gameState.classKey === "mage"
      ? Math.min(
          6,
          Math.max(
            0,
            floorValue(passives.attackApHits)
          )
        )
      : 0;


  // 타격당 기본 피해 2 + AP 24%

  const magicBurstDamage =
    magicBurstHits > 0
      ? Math.max(
          0,
          floorValue(
            passives.attackApBaseDamage +
            ap * passives.attackApRatio
          )
        )
      : 0;


  // ==================== 최종 능력치 반환 ====================

  return {

    // 기본 능력치

    hp,

    atk,

    ap,

    spd,

    maxSpd,

    crit,

    critMultiplier,


    // 기본 공격 피해

    rawBasicAttackDamage,

    basicAttackDamage,

    basicAttackMultiplier,


    // 패시브 피해

    attackExtraDamage,

    magicBurstDamage,

    magicBurstHits,

    extraAttackChance,

    counterDamage,


    // 불굴의 의지

    indomitableDamageRatio,

    indomitableBaseReduction,

    indomitableReductionCap,


    // 광전사의 투지

    berserkFlatDamageReduction,

    lowHpBasicAttackDamageBonus,


    // 피해 증감

    damageReduction,

    damageBonus,

    damagePenalty,

    lowHpDamageBonus,

    fullHpDamageReduction,

    criticalDamageReduction,


    // 조건부 치명타 증가

    lowEnemyHpCritBonus,

    lowHpCritBonus,

    lowHpCritDamageBonus,


    // 확률형 피해 감소

    guardChance,

    guardDamageReduction,


    // 능력치 전환

    convertedAtk,

    convertedAp,

    convertedPassiveAtk,


    // 능력치 증가 및 감소 배율

    atkMultiplier,

    apMultiplier,


    // 층수 비례 능력치

    floorBonus,


    // 오만의 왕관

    crownActive: items.crown > 0,

    crownCount: items.crownCount,

    crownPrimary,

    crownSecondary,

    crownCritical,


    // 조건부 효과 판정

    hpRatio,

    isLowHp,

    isBerserk,

    isLastStrike,

    isEnemyLowHp

  };

}


// ==================== 고정 피해 감소 계산 ====================

// 피해량 난수 및 치명타 적용 이후 호출.
// 비율 피해 감소보다 먼저 적용.

export function calculateFlatDamageReduction(
  damage,
  stats = getPlayerStats()
) {

  if (
    !stats ||
    !Number.isFinite(damage) ||
    damage <= 0
  ) {
    return 0;
  }


  // ==================== 불굴의 의지 ====================

  const indomitableReduction = Math.max(
    0,
    floorValue(
      Math.min(
        stats.indomitableBaseReduction +
        damage *
        stats.indomitableDamageRatio,

        stats.indomitableReductionCap
      )
    )
  );


  // ==================== 광전사의 투지 ====================

  const berserkReduction = Math.max(
    0,
    stats.berserkFlatDamageReduction
  );


  // ==================== 최종 고정 피해 감소 ====================

  return Math.min(
    damage,
    Math.max(
      0,
      indomitableReduction +
      berserkReduction
    )
  );

}


// ==================== 엘리트 패시브 포인트 계산 ====================

function getEarnedElitePassivePoints(
  clearedFloor
) {

  if (
    !Number.isSafeInteger(clearedFloor) ||
    clearedFloor < 0
  ) {
    return 0;
  }

  const cycles = Math.floor(
    clearedFloor / 200
  );

  const remainder =
    clearedFloor % 200;

  const eliteFloors = [
    10,
    50,
    150,
    190
  ];

  return (
    cycles * eliteFloors.length +
    eliteFloors.filter(
      floor => floor <= remainder
    ).length
  );

}


// ==================== 전체 획득 가능 패시브 포인트 ====================

// 서버 저장 검증에서도 직접 참조하는 함수.

export function getEarnedPassivePoints(
  clearedFloor
) {

  if (
    !Number.isSafeInteger(clearedFloor) ||
    clearedFloor < 0
  ) {
    return 0;
  }

  return (
    INITIAL_PASSIVE_POINTS +
    getEarnedElitePassivePoints(clearedFloor)
  );

}


// ==================== 엘리트 패시브 포인트 지급 ====================

export function grantElitePassivePoint(
  gameState = state
) {

  if (
    !gameState.enemy?.isElite ||
    gameState.enemy.currentHp !== 0 ||
    !gameState.player ||
    gameState.player.hp <= 0
  ) {
    return 0;
  }

  const spent = Object.values(
    gameState.passives
  ).reduce(
    (sum, level) => sum + level,
    0
  );

  const earned = getEarnedPassivePoints(
    gameState.floor
  );

  const missing = Math.max(
    0,
    earned -
    spent -
    gameState.passivePoints
  );

  const granted = Math.min(
    1,
    missing
  );

  gameState.passivePoints += granted;

  return granted;

}


// ==================== 패시브 강화 가능 여부 ====================

export function canUpgradePassive(
  passiveId,
  gameState = state
) {

  const allowedPhases = [
    "passiveSetup",
    "shop"
  ];

  return (
    allowedPhases.includes(gameState.phase) &&
    !!gameState.player &&
    gameState.player.hp > 0 &&
    !!gameState.classKey &&
    gameState.passivePoints > 0 &&
    !!getPassive(
      gameState.classKey,
      passiveId
    ) &&
    getPassiveLevel(
      gameState.passives,
      passiveId
    ) < MAX_PASSIVE_LEVEL
  );

}


// ==================== 패시브 강화 ====================

export function upgradePassive(
  passiveId,
  gameState = state
) {

  if (!canUpgradePassive(passiveId, gameState)) {
    return false;
  }

  const beforeMaxHp = getMaxHp(gameState);

  const currentLevel = getPassiveLevel(
    gameState.passives,
    passiveId
  );

  gameState.passives[passiveId] =
    currentLevel + 1;

  gameState.passivePoints--;

  syncPlayerHp(
    beforeMaxHp,
    gameState
  );

  return true;

}


// ==================== 다음 층 진입 ====================

export function advanceFloor() {

  if (state.phase !== "shop") {
    return false;
  }

  if (
    !state.player ||
    state.player.hp <= 0 ||
    getMaxHp() <= 0
  ) {
    return false;
  }

  if (!Number.isSafeInteger(state.floor + 1)) {
    return false;
  }

  const beforeMaxHp = getMaxHp();

  const nextFloor = state.floor + 1;

  const nextEnemy = createEnemy(nextFloor);

  state.floor = nextFloor;

  state.rerollCount = 0;

  state.rewards = [];

  state.enemy = nextEnemy;

  state.lastPlayerAttack = 0;

  state.lastEnemyAttack = 0;


  // 최대 생명력 소진 시 사망 상태 유지

  if (!syncPlayerHp(beforeMaxHp, state)) {
    return false;
  }

  state.phase = "combat";

  return true;

}


// ==================== 최고 클리어 층수 ====================

export function getHighestFloor() {

  if (
    state.phase === "reward" ||
    state.phase === "shop" ||
    state.phase === "victory"
  ) {
    return state.floor;
  }


  // 보상 획득으로 사망

  if (
    state.phase === "dead" &&
    state.enemy?.currentHp === 0
  ) {
    return state.floor;
  }


  // 일반 전투 사망

  return Math.max(
    0,
    state.floor - 1
  );

}


// ==================== 리더보드 빌드 데이터 ====================

export function createLeaderboardBuild(
  gameState = state
) {

  const stats = getPlayerStats(gameState);

  if (!stats || !gameState.classKey) {
    return null;
  }

  return {

    // 최종 능력치

    final_stats: {

      maxHp: stats.hp,

      atk: stats.atk,

      ap: stats.ap,

      spd: stats.spd,

      crit: stats.crit * 100,

      critDamage: stats.critMultiplier * 100

    },


    // 현재 보유한 특수 아이템

    special_items: getOwnedItems(
      gameState.items
    ).map(
      ({ id, name, count }) => ({
        id,
        name,
        count
      })
    ),


    // 해금한 패시브

    passives: getClass(
      gameState.classKey
    ).passives
      .map(
        ({ id, name }) => ({
          id,
          name,

          level: getPassiveLevel(
            gameState.passives,
            id
          )
        })
      )
      .filter(
        passive => passive.level > 0
      )

  };

}


// ==================== 리더보드 스냅샷 생성 ====================

export function captureLeaderboardSnapshot() {

  if (
    !state.player ||
    state.enemy?.currentHp !== 0
  ) {
    return null;
  }

  const floor = state.floor;

  if (
    !Number.isSafeInteger(floor) ||
    floor < 1
  ) {
    return null;
  }


  // 동일 층의 스냅샷은 덮어쓰지 않음

  if (state.leaderboardSnapshot?.floor === floor) {
    return state.leaderboardSnapshot;
  }

  const build = createLeaderboardBuild();

  if (!build) {
    return null;
  }

  state.leaderboardSnapshot = {
    floor,
    classKey: state.classKey,
    build
  };

  return state.leaderboardSnapshot;

}


// ==================== 리더보드 스냅샷 복원 ====================

function normalizeLeaderboardSnapshot(
  snapshot,
  data
) {

  if (
    !snapshot ||
    snapshot.classKey !== data.classKey
  ) {
    return null;
  }

  const floor =
    data.phase === "combat"
      ? data.floor - 1
      : data.floor;

  if (
    !Number.isSafeInteger(snapshot.floor) ||
    snapshot.floor !== floor ||
    floor < 1
  ) {
    return null;
  }

  const build = snapshot.build;

  if (
    !build ||
    !build.final_stats ||
    !Array.isArray(build.special_items) ||
    !Array.isArray(build.passives)
  ) {
    return null;
  }

  const keys = [
    "maxHp",
    "atk",
    "ap",
    "spd",
    "crit",
    "critDamage"
  ];

  if (!keys.every(
    key =>
      Number.isFinite(build.final_stats[key]) &&
      build.final_stats[key] >= 0
  )) {
    return null;
  }

  return snapshot;

}


// ==================== 로그인 여부 ====================

export function isLoggedIn() {

  // 서버에서 공통 게임 모듈을 참조할 때
  // 브라우저 DOM 접근 방지

  if (typeof document === "undefined") {
    return false;
  }

  const userId = Number(
    document.body?.dataset.userId
  );

  return (
    Number.isSafeInteger(userId) &&
    userId > 0
  );

}


// ==================== 관리자 여부 ====================

export function isAdmin() {

  return (
    typeof document !== "undefined" &&
    document.body?.dataset.userRole === "admin"
  );

}


// ==================== 저장용 게임 데이터 ====================

export function createSaveData() {

  return {

    version: state.version,

    phase: state.phase,

    floor: state.floor,

    classKey: state.classKey,

    player: state.player,

    enemy: state.enemy,

    gold: state.gold,

    passivePoints: state.passivePoints,

    passives: { ...state.passives },

    items: state.items,

    leaderboardSnapshot: state.leaderboardSnapshot,

    rewards: state.rewards,

    rerollCount: state.rerollCount

  };

}


// ==================== 몬스터 데이터 복원 ====================

function normalizeEnemyData(
  enemy,
  floor
) {

  if (
    !enemy ||
    typeof enemy !== "object"
  ) {
    return null;
  }

  const monster = MONSTERS.find(
    monster => monster.id === enemy.id
  );

  return {

    ...enemy,

    name: monster?.name ?? enemy.name,

    image: monster?.image ?? enemy.image,

    isBoss:
      enemy.isBoss ??
      monster?.isBoss ??
      false,

    isElite:
      enemy.isElite ??
      monster?.isElite ??
      false,

    spd: enemy.spd ?? calculateEnemySpd(
      monster?.spd ?? (1000 / 1400),
      floor
    ),

    crit: enemy.crit ?? calculateEnemyCrit(
      monster?.crit ?? 0.03,
      floor
    )

  };

}


// ==================== 기존 저장 데이터 호환 ====================

// 초기 패시브 포인트가 없던 기존 저장 데이터에
// 초기 지급 포인트를 한 번만 보충.
//
// 기존 패시브 레벨과 특수 아이템은 유지.

function migrateLegacySave(data) {

  if (
    !data ||
    typeof data !== "object" ||
    data.version !== SAVE_VERSION ||
    !Number.isSafeInteger(data.floor) ||
    data.floor < 1 ||
    !data.player?.base ||
    !data.passives ||
    typeof data.passives !== "object" ||
    Array.isArray(data.passives) ||
    !Number.isSafeInteger(data.passivePoints) ||
    data.passivePoints < 0 ||
    !["combat", "reward", "shop"].includes(data.phase)
  ) {
    return data;
  }

  let classData;

  try {

    classData = getClass(data.classKey);

  } catch {

    return data;

  }

  const levels = Object.values(data.passives);

  if (!levels.every(
    level =>
      Number.isInteger(level) &&
      level >= 1 &&
      level <= MAX_PASSIVE_LEVEL
  )) {
    return data;
  }

  const spentPoints = levels.reduce(
    (sum, level) => sum + level,
    0
  );

  const clearedFloor =
    data.phase === "combat"
      ? data.floor - 1
      : data.floor;

  const legacyEarned =
    getEarnedElitePassivePoints(clearedFloor);

  const totalPoints =
    spentPoints +
    data.passivePoints;


  // 초기 패시브 포인트 중복 지급 방지

  if (totalPoints !== legacyEarned) {
    return data;
  }

  return {

    ...data,

    passivePoints:
      data.passivePoints +
      INITIAL_PASSIVE_POINTS,

    player: {

      ...data.player,

      base: {

        ...data.player.base,

        spd: classData.base.spd

      }

    }

  };

}


// ==================== 저장 데이터 유효성 확인 ====================

export function isValidSave(data) {

  if (
    !data ||
    typeof data !== "object"
  ) {
    return false;
  }


  // ==================== 저장 버전 ====================

  if (data.version !== SAVE_VERSION) {
    return false;
  }


  // ==================== 층수 ====================

  if (
    !Number.isSafeInteger(data.floor) ||
    data.floor < 1
  ) {
    return false;
  }


  // ==================== 골드 ====================

  if (
    !Number.isSafeInteger(data.gold) ||
    data.gold < 0
  ) {
    return false;
  }


  // ==================== 보상 리롤 횟수 ====================

  if (
    !Number.isSafeInteger(data.rerollCount) ||
    data.rerollCount < 0
  ) {
    return false;
  }


  // ==================== 진행 상태 ====================

  const allowedPhases = [
    "combat",
    "reward",
    "shop"
  ];

  if (!allowedPhases.includes(data.phase)) {
    return false;
  }


  // ==================== 클래스 ====================

  let classData;

  try {

    classData = getClass(data.classKey);

  } catch {

    return false;

  }


  // ==================== 패시브 및 보상 ====================

  if (
    !data.passives ||
    typeof data.passives !== "object" ||
    Array.isArray(data.passives) ||
    !Array.isArray(data.rewards) ||
    !Number.isSafeInteger(data.passivePoints) ||
    data.passivePoints < 0
  ) {
    return false;
  }

  const allowedPassives = new Set(
    classData.passives.map(
      passive => passive.id
    )
  );

  let spentPoints = 0;

  for (const [id, level] of Object.entries(data.passives)) {

    if (
      !allowedPassives.has(id) ||
      !Number.isInteger(level) ||
      level < 1 ||
      level > MAX_PASSIVE_LEVEL
    ) {
      return false;
    }

    spentPoints += level;

  }

  const clearedFloor =
    data.phase === "combat"
      ? data.floor - 1
      : data.floor;


  // ==================== 패시브 포인트 총량 ====================

  if (
    spentPoints +
    data.passivePoints !==
    getEarnedPassivePoints(clearedFloor)
  ) {
    return false;
  }


  // ==================== 특수 아이템 ====================

  if (
    data.items !== undefined &&
    !isValidItems(data.items)
  ) {
    return false;
  }


  // ==================== 플레이어 데이터 ====================

  if (
    !data.player ||
    !data.player.base
  ) {
    return false;
  }

  const stats = [
    "hp",
    "atk",
    "ap",
    "spd",
    "crit"
  ];

  for (const stat of stats) {

    if (
      !Number.isFinite(data.player.base[stat]) ||
      data.player.base[stat] < 0
    ) {
      return false;
    }

  }

  if (
    data.player.base.hp <= 0 ||
    data.player.base.spd <= 0
  ) {
    return false;
  }


  // ==================== 최대 생명력 ====================

  const maxHp = getMaxHp(data);

  if (
    !Number.isFinite(maxHp) ||
    maxHp <= 0
  ) {
    return false;
  }


  // ==================== 현재 생명력 ====================

  if (
    !Number.isFinite(data.player.hp) ||
    data.player.hp <= 0 ||
    data.player.hp > maxHp
  ) {
    return false;
  }


  // ==================== 몬스터 데이터 ====================

  const enemy = normalizeEnemyData(
    data.enemy,
    data.floor
  );

  if (!enemy) {
    return false;
  }


  // ==================== 몬스터 생명력 ====================

  if (
    !Number.isFinite(enemy.maxHp) ||
    !Number.isFinite(enemy.currentHp) ||
    enemy.maxHp <= 0 ||
    enemy.currentHp < 0 ||
    enemy.currentHp > enemy.maxHp
  ) {
    return false;
  }


  // ==================== 몬스터 공격력 ====================

  if (
    !Number.isFinite(enemy.atk) ||
    enemy.atk < 0
  ) {
    return false;
  }


  // ==================== 몬스터 공격 속도 ====================

  // enemy.js의 실제 공격 속도 상한 참조

  if (
    !Number.isFinite(enemy.spd) ||
    enemy.spd <= 0 ||
    enemy.spd > ENEMY_GROWTH.maxSpd
  ) {
    return false;
  }


  // ==================== 몬스터 치명타 확률 ====================

  // enemy.js의 실제 치명타 확률 상한 참조

  if (
    !Number.isFinite(enemy.crit) ||
    enemy.crit < 0 ||
    enemy.crit > ENEMY_GROWTH.maxCrit
  ) {
    return false;
  }


  // ==================== 전투 중 몬스터 생존 확인 ====================

  if (
    data.phase === "combat" &&
    enemy.currentHp <= 0
  ) {
    return false;
  }


  // ==================== 보상 및 상점 단계 ====================

  if (
    (
      data.phase === "reward" ||
      data.phase === "shop"
    ) &&
    enemy.currentHp !== 0
  ) {
    return false;
  }

  return true;

}


// ==================== 저장 데이터 복원 ====================

export function restoreState(data) {

  const normalizedData =
    migrateLegacySave(data);

  if (!isValidSave(normalizedData)) {
    return false;
  }

  const enemy = normalizeEnemyData(
    normalizedData.enemy,
    normalizedData.floor
  );

  resetState();

  Object.assign(state, {

    version: normalizedData.version,

    phase: normalizedData.phase,

    floor: normalizedData.floor,

    classKey: normalizedData.classKey,

    player: {

      ...normalizedData.player,

      base: {
        ...normalizedData.player.base
      }

    },

    enemy,

    gold: normalizedData.gold,

    passivePoints: normalizedData.passivePoints,

    passives: {
      ...normalizedData.passives
    },

    items: normalizedData.items
      ? { ...normalizedData.items }
      : createInitialItems(),

    leaderboardSnapshot: normalizeLeaderboardSnapshot(
      normalizedData.leaderboardSnapshot,
      normalizedData
    ),

    rewards: normalizedData.rewards,

    rerollCount: normalizedData.rerollCount

  });

  return true;

}


// ==================== 저장 요청 순서 관리 ====================

// 저장 및 삭제 요청을 순차적으로 처리.
//
// 이전 저장 요청이 완료되기 전에
// 다음 저장 또는 삭제 요청을 전송하지 않는다.

let saveQueue = Promise.resolve();


function queueSaveRequest(task) {

  const request = saveQueue.then(task);

  // 이전 요청이 실패하더라도
  // 이후 요청은 정상적으로 실행되도록 유지.

  saveQueue = request.catch(() => {});

  return request;

}


// ==================== 저장 재시도 대기 ====================

function waitForSaveRetry() {

  return new Promise(resolve => {

    setTimeout(
      resolve,
      SAVE_CONFIG.retryDelay
    );

  });

}


// ==================== 저장 재시도 가능 여부 ====================

function canRetrySave(status) {

  return (
    status === 408 ||
    status >= 500
  );

}


// ==================== 서버에 게임 저장 ====================

export async function saveGame() {

  if (
    !isLoggedIn() ||
    isAdmin()
  ) {
    return false;
  }


  // ==================== 저장 데이터 생성 ====================

  const data = createSaveData();


  // ==================== 로컬 유효성 검증 ====================

  if (!isValidSave(data)) {

    console.warn(
      "[게임 저장 실패] 클라이언트 데이터 검증 실패",
      {
        floor: data.floor,
        phase: data.phase,
        classKey: data.classKey,
        hp: data.player?.hp,
        maxHp: data.player
          ? getMaxHp(data)
          : null
      }
    );

    return false;

  }


  // ==================== 호출 시점 저장 데이터 고정 ====================

  // 요청 대기 및 재시도 중에 게임 상태가 변경되어도
  // 동일한 저장 데이터가 전송되도록 유지.

  const body = JSON.stringify(data);

  const saveFloor = data.floor;

  const savePhase = data.phase;


  // ==================== 저장 요청 등록 ====================

  return queueSaveRequest(async () => {

    for (
      let attempt = 1;
      attempt <= SAVE_CONFIG.maxAttempts;
      attempt++
    ) {

      try {


        // ==================== 서버 저장 요청 ====================

        const response = await fetch("/api/save", {

          method: "POST",

          headers: {
            "Content-Type": "application/json"
          },

          body

        });


        // ==================== 정상 응답 ====================

        if (response.ok) {

          const result = await response.json();

          if (
            result.success === true &&
            result.skipped !== true &&
            result.saved !== false
          ) {
            return true;
          }

          console.warn(
            "[게임 저장 실패] 서버가 저장을 완료하지 않음",
            {
              floor: saveFloor,
              phase: savePhase,
              message: result.message
            }
          );

          return false;

        }


        // ==================== 오류 응답 ====================

        let message = "";

        try {

          const result = await response.json();

          message = result.message ?? "";

        } catch {

          // JSON이 아닌 오류 응답도 처리 가능하도록 유지.

        }

        console.warn(
          "[게임 저장 실패] 서버 요청 오류",
          {
            floor: saveFloor,
            phase: savePhase,
            status: response.status,
            attempt,
            message
          }
        );


        // 잘못된 저장 데이터 또는 인증 오류는
        // 반복 요청해도 해결되지 않으므로 즉시 종료.

        if (!canRetrySave(response.status)) {
          return false;
        }

      } catch (error) {


        // ==================== 통신 오류 ====================

        console.error(
          "[게임 저장 실패] 통신 오류",
          {
            floor: saveFloor,
            phase: savePhase,
            attempt,
            error
          }
        );

      }


      // ==================== 자동 재시도 ====================

      if (attempt < SAVE_CONFIG.maxAttempts) {

        console.warn(
          "[게임 저장 재시도]",
          {
            floor: saveFloor,
            phase: savePhase,
            nextAttempt: attempt + 1
          }
        );

        await waitForSaveRetry();

      }

    }


    // 모든 저장 시도가 실패한 경우.
    // 사용자 대상 경고 UI는 출력하지 않는다.

    return false;

  });

}


// ==================== 서버에서 게임 불러오기 ====================

export async function loadGame() {

  if (
    !isLoggedIn() ||
    isAdmin()
  ) {
    return false;
  }

  try {


    // 기존 저장 요청 완료 대기

    await saveQueue;

    const response = await fetch("/api/save", {

      cache: "no-store"

    });


    // ==================== 서버 응답 확인 ====================

    if (!response.ok) {

      console.warn(
        "[게임 불러오기 실패] 서버 응답 오류",
        response.status
      );

      return false;

    }

    const result = await response.json();


    // ==================== 저장 데이터 확인 ====================

    if (
      result.success !== true ||
      !result.save
    ) {

      if (result.message) {

        console.warn(
          "[게임 불러오기]",
          result.message
        );

      }

      return false;

    }


    // ==================== 게임 상태 복원 ====================

    const restored = restoreState(result.save);

    if (!restored) {

      console.warn(
        "[게임 불러오기 실패] 저장 데이터 복원 실패",
        {
          floor: result.save.floor,
          phase: result.save.phase,
          classKey: result.save.classKey
        }
      );

    }

    return restored;

  } catch (error) {

    console.error(
      "게임 불러오기 실패:",
      error
    );

    return false;

  }

}


// ==================== 서버 저장 데이터 삭제 ====================

export async function deleteSave() {

  if (
    !isLoggedIn() ||
    isAdmin()
  ) {
    return false;
  }


  // 진행 중인 저장 요청 뒤에 삭제 요청을 등록.
  // 저장 데이터 삭제 이후 이전 저장 요청이
  // 다시 실행되는 문제를 방지.

  return queueSaveRequest(async () => {

    try {

      const response = await fetch("/api/save", {

        method: "DELETE"

      });

      if (!response.ok) {

        console.warn(
          "[게임 저장 데이터 삭제 실패]",
          response.status
        );

        return false;

      }

      const result = await response.json();

      return (
        result.success === true &&
        result.skipped !== true &&
        result.deleted !== false
      );

    } catch (error) {

      console.error(
        "저장 데이터 삭제 실패:",
        error
      );

      return false;

    }

  });

}
