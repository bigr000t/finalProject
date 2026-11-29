"use strict";

import {
  state,
  getPlayerStats,
  COMBAT_CONFIG,
  calculateFlatDamageReduction,
  grantElitePassivePoint
} from "./state.js";

import {
  getClearGold,
  grantGold,
  drawRewards
} from "./reward.js";

import {
  ITEM_CONFIG,
  getItemEffects,
  getReflectionDamage,
  getShiningBladeDamage,
  consumeItem
} from "./item.js";


// ==================== 전투 기본 설정 ====================

export const BATTLE_CONFIG = {
  playerAttackInterval: 1000,
  enemyAttackInterval: 1400,
  enemyCritChance: 0.03,
  tickInterval: COMBAT_CONFIG.tickInterval
};


// ==================== 전투 연출 설정 ====================

export const EFFECT_CONFIG = {
  attackDuration: 150,
  hitDuration: 180,
  criticalDuration: 250,
  deathDuration: 500,

  // 마력 폭발 전체 연출 시간
  magicBurstDuration: 100
};


// ==================== 피해량 난수 ====================

// 정수 백분율 단위 균등 난수
// 최솟값과 최댓값 모두 등장 가능

export function rollDamageMultiplier(
  min = COMBAT_CONFIG.playerDamageRandomMin,
  max = COMBAT_CONFIG.playerDamageRandomMax
) {

  const minPercent = Math.round(min * 100);
  const maxPercent = Math.round(max * 100);

  const randomPercent =
    minPercent +
    Math.floor(
      Math.random() *
      (maxPercent - minPercent + 1)
    );

  return randomPercent / 100;

}


// ==================== 피해량 계산 ====================

// 기본 공격 피해 × 치명타 배율 × 피해량 난수
// rawDamage는 최종 연산 이전 소수점 유지

export function calculateDamage(
  baseDamage,
  critChance = 0,
  critMultiplier = COMBAT_CONFIG.baseCritMultiplier,
  randomMin = COMBAT_CONFIG.playerDamageRandomMin,
  randomMax = COMBAT_CONFIG.playerDamageRandomMax
) {

  const chance = Math.min(
    1,
    Math.max(0, critChance)
  );

  const critical = Math.random() < chance;

  const randomMultiplier = rollDamageMultiplier(
    randomMin,
    randomMax
  );

  const rawDamage = Math.max(
    0,

    baseDamage *
    (
      critical
        ? critMultiplier
        : 1
    ) *
    randomMultiplier
  );

  const damage = Math.max(
    1,
    Math.floor(rawDamage + 1e-9)
  );

  return {
    damage,
    rawDamage,
    critical,
    randomMultiplier
  };

}


// ==================== 플레이어 공격 주기 ====================

export function getPlayerAttackInterval() {

  const stats = getPlayerStats();

  if (
    !stats ||
    !Number.isFinite(stats.spd) ||
    stats.spd <= 0
  ) {

    return BATTLE_CONFIG.playerAttackInterval;

  }

  return (
    BATTLE_CONFIG.playerAttackInterval /
    stats.spd
  );

}


// ==================== 몬스터 공격 주기 ====================

export function getEnemyAttackInterval() {

  const spd = state.enemy?.spd;

  if (!Number.isFinite(spd) || spd <= 0) {

    return BATTLE_CONFIG.enemyAttackInterval;

  }

  return 1000 / spd;

}


// ==================== 몬스터 치명타 확률 ====================

export function getEnemyCritChance() {

  const crit = state.enemy?.crit;

  if (!Number.isFinite(crit)) {

    return BATTLE_CONFIG.enemyCritChance;

  }

  return Math.min(
    0.8,
    Math.max(0, crit)
  );

}


// ==================== 공격 연출 정보 ====================

export function createAttackEffect(attacker, critical) {

  return {

    attacker,

    target: attacker === "player"
      ? "enemy"
      : "player",

    attackDuration: EFFECT_CONFIG.attackDuration,

    hitDuration: EFFECT_CONFIG.hitDuration,

    flash: true,

    shake: critical,

    shakeDuration: critical
      ? EFFECT_CONFIG.criticalDuration
      : 0

  };

}


// ==================== 흡혈의 반지 ====================

// 기본 공격의 실제 피해량에만 적용
// 반격, 반사, 패시브 및 아이템 추가 피해는 흡혈 제외
// 실제 기본 공격 피해가 양수이면 최소 회복량 보장
// 오만의 왕관 보유 시 효과 무효화

export function applyLifesteal(damage) {

  const effects = getItemEffects(state.items);

  if (
    effects.lifesteal <= 0 ||
    !Number.isFinite(damage) ||
    damage <= 0 ||
    !state.player ||
    state.player.hp <= 0
  ) {

    return 0;

  }

  const stats = getPlayerStats();

  if (!stats || stats.hp <= 0) {

    return 0;

  }

  const beforeHp = state.player.hp;

  const healAmount = Math.max(
    ITEM_CONFIG.minLifestealHeal,
    Math.floor(damage * effects.lifesteal + 1e-9)
  );

  state.player.hp = Math.min(
    stats.hp,
    state.player.hp + healAmount
  );

  return state.player.hp - beforeHp;

}


// ==================== 빛나는 칼날 ====================

// 기본 공격 및 연격 직후 독립적으로 적용
// 치명타, 흡혈, 피해량 난수 및 기본 공격 피해 증감 미적용
// 몬스터가 이미 사망했거나 왕관으로 무효화되면 미발동

export function applyShiningBlade() {

  if (
    state.phase !== "combat" ||
    !state.player ||
    state.player.hp <= 0 ||
    !state.enemy ||
    state.enemy.currentHp <= 0
  ) {
    return 0;
  }

  const damage = getShiningBladeDamage(
    state.items,
    state.floor
  );

  if (damage <= 0) {
    return 0;
  }

  const beforeHp = state.enemy.currentHp;

  state.enemy.currentHp = Math.max(
    0,
    beforeHp - damage
  );

  return beforeHp - state.enemy.currentHp;

}


// ==================== 가시 장갑 ====================

// 변경된 반사 피해 공식은 item.js에서 계산
// 치명타, 흡혈, 피해량 난수 미적용

export function applyReflection() {

  if (!state.enemy) {

    return 0;

  }

  const damage = getReflectionDamage(
    state.items,
    state.floor
  );

  if (
    damage <= 0 ||
    state.enemy.currentHp <= 0
  ) {

    return 0;

  }

  const beforeHp = state.enemy.currentHp;

  state.enemy.currentHp = Math.max(
    0,
    state.enemy.currentHp - damage
  );

  return beforeHp - state.enemy.currentHp;

}


// ==================== 전사 패시브 : 응징 ====================

// 기본 피해 5 +
// 최대 생명력 × 5% × 레벨 +
// 주문력 × 35% × 레벨
//
// 실제 피해량은 state.js에서 계산
// 치명타, 흡혈, 피해량 난수 미적용

export function applyCounterDamage() {

  if (
    state.classKey !== "warrior" ||
    !state.player ||
    !state.enemy
  ) {

    return 0;

  }

  const stats = getPlayerStats();

  const damage = stats.counterDamage;

  if (
    damage <= 0 ||
    state.enemy.currentHp <= 0
  ) {

    return 0;

  }

  const beforeHp = state.enemy.currentHp;

  state.enemy.currentHp = Math.max(
    0,
    state.enemy.currentHp - damage
  );

  return beforeHp - state.enemy.currentHp;

}


// ==================== 불사의 증표 ====================

// 기존 아이템 효과 유지
// 전투 중 사망 시에만 소생
// 최대 생명력이 0 이하이면 소생 불가

export function tryRevive() {

  if (
    state.phase !== "combat" ||
    !state.player ||
    state.player.hp > 0
  ) {

    return null;

  }


  // ==================== 최대 생명력 확인 ====================

  const stats = getPlayerStats();

  if (!stats || stats.hp <= 0) {

    return null;

  }


  // ==================== 증표 효과 확인 ====================

  const effects = getItemEffects(state.items);

  if (effects.revive <= 0) {

    return null;

  }


  // ==================== 증표 소모 ====================

  const consumed = consumeItem(
    state.items,
    "immortalMark"
  );

  if (!consumed) {

    return null;

  }


  // ==================== 생명력 회복 ====================

  const reviveHp = Math.max(
    1,
    Math.floor(
      stats.hp * ITEM_CONFIG.reviveHpRatio
    )
  );

  state.player.hp = Math.min(
    stats.hp,
    reviveHp
  );

  const remaining = getItemEffects(
    state.items
  ).revive;


  // ==================== 소생 이벤트 ====================

  return {

    type: "revive",

    target: "player",

    hp: state.player.hp,

    remaining,

    effect: {
      target: "player",
      animation: "revive",
      duration: 700
    },

    message:
      `불사의 증표 발동! ` +
      `HP ${state.player.hp}로 소생 ` +
      `(남은 증표: ${remaining}개)`

  };

}


// ==================== 가하는 기본 공격 피해 증감 ====================

// 맹목의 검 : 기본 공격 피해 증가
// 광전사의 심장 : 저체력 기본 공격 피해 증가
// 경솔한 칼날 : 기본 공격 피해 감소
//
// 기존 아이템 피해 증감 효과는 합연산
// 클래스 기본 공격 피해 증폭은 state.js에서 적용

export function applyDamageBonus(
  damage,
  stats = getPlayerStats()
) {

  if (!stats) {

    return 0;

  }

  const damageMultiplier = Math.max(
    0,

    1 +
    stats.damageBonus +
    stats.lowHpDamageBonus -
    stats.damagePenalty
  );

  const finalDamage =
    damage * damageMultiplier;

  return Math.max(
    1,
    Math.floor(finalDamage + 1e-9)
  );

}


// ==================== 수호자의 망토 ====================

// 적의 공격마다 독립적인 확률 판정

export function rollGuard(
  stats = getPlayerStats()
) {

  if (!stats || stats.guardChance <= 0) {

    return false;

  }

  return Math.random() < stats.guardChance;

}


// ==================== 받는 비율 피해 감소 계산 ====================

// 순결의 방패
// 수호의 부적
// 수호자의 망토
//
// 기존 아이템 피해 감소 방식 유지
// 모든 비율 피해 감소 효과는 합연산
// 고정 피해 감소 효과는 별도로 처리

export function getTotalDamageReduction(
  critical = false,
  guarded = false,
  stats = getPlayerStats()
) {

  if (!stats) {

    return 0;

  }


  // ==================== 기본 피해 감소 ====================

  const reduction = Math.max(
    0,
    stats.damageReduction
  );


  // ==================== 순결의 방패 ====================

  const fullHpReduction = Math.max(
    0,
    stats.fullHpDamageReduction
  );


  // ==================== 수호의 부적 ====================

  const criticalReduction = critical

    ? Math.max(
        0,
        stats.criticalDamageReduction
      )

    : 0;


  // ==================== 수호자의 망토 ====================

  const guardReduction = guarded

    ? Math.max(
        0,
        stats.guardDamageReduction
      )

    : 0;


  // ==================== 최종 비율 피해 감소 ====================

  return (
    reduction +
    fullHpReduction +
    criticalReduction +
    guardReduction
  );

}


// ==================== 받는 피해 감소 ====================

// 적용 순서
//
// 1. 치명타 및 피해량 난수가 적용된 피해
// 2. 불굴의 의지 및 광전사의 투지 고정 피해 감소
// 3. 특수 아이템 비율 피해 감소
// 4. 소수점 이하 버림
// 5. 최종 피해량 최소 0 제한

export function applyDamageReduction(
  damage,
  critical = false,
  guarded = false,
  stats = getPlayerStats()
) {

  if (
    !Number.isFinite(damage) ||
    damage <= 0
  ) {

    return 0;

  }


  // ==================== 고정 피해 감소 ====================

  const flatReduction = calculateFlatDamageReduction(
    damage,
    stats
  );

  const damageAfterFlat = Math.max(
    0,
    damage - flatReduction
  );


  // ==================== 비율 피해 감소 ====================

  const totalReduction = getTotalDamageReduction(
    critical,
    guarded,
    stats
  );

  const finalDamage =
    damageAfterFlat *
    Math.max(0, 1 - totalReduction);


  // ==================== 최종 피해량 ====================

  return Math.max(
    0,
    Math.floor(finalDamage + 1e-9)
  );

}


// ==================== 기존 패시브 추가 피해 호환 ====================

// 최후의 일격이 치명타 강화 패시브로 변경됨.
// 기존 외부 모듈 import 호환을 위해 함수 유지.

export function calculatePassiveExtraDamage(
  stats = getPlayerStats()
) {

  return 0;

}


// ==================== 마법사 패시브 : 마력 폭발 ====================

// 타격당 기본 피해 2 + 주문력의 24%
// 레벨별 추가 타격 횟수 : 2 / 4 / 6회
//
// 치명타, 흡혈, 기본 공격 피해 증감,
// 피해량 난수 미적용
//
// 모든 타격은 즉시 처리하며 연출만 별도로 수행

export function applyMagicBurst(
  stats = getPlayerStats()
) {

  const hits = [];

  if (
    state.classKey !== "mage" ||
    state.phase !== "combat" ||
    !state.player ||
    state.player.hp <= 0 ||
    !state.enemy ||
    state.enemy.currentHp <= 0 ||
    !stats
  ) {

    return hits;

  }


  // ==================== 타격당 피해량 ====================

  const damage = Math.max(
    0,
    Math.floor(stats.magicBurstDamage ?? 0)
  );


  // ==================== 최대 추가 타격 횟수 ====================

  const hitCount = Math.min(
    6,
    Math.max(
      0,
      Math.floor(stats.magicBurstHits ?? 0)
    )
  );

  if (damage <= 0 || hitCount <= 0) {

    return hits;

  }


  // ==================== 다단히트 처리 ====================

  for (let i = 0; i < hitCount; i++) {

    // 몬스터 사망 시 남은 공격 중단

    if (state.enemy.currentHp <= 0) {

      break;

    }

    const beforeHp = state.enemy.currentHp;

    state.enemy.currentHp = Math.max(
      0,
      state.enemy.currentHp - damage
    );

    const actualDamage =
      beforeHp - state.enemy.currentHp;


    // ==================== 개별 타격 결과 ====================

    hits.push({

      hit: i + 1,

      damage: actualDamage,

      remainingHp: state.enemy.currentHp,

      defeated: state.enemy.currentHp === 0

    });

  }

  return hits;

}


// ==================== 도적 패시브 : 연격 ====================

// 최초 해금 확률 3%
// 레벨당 추가 발동 확률 10%p
// 최종 13 / 23 / 33%

export function canExtraAttack() {

  if (
    state.classKey !== "rogue" ||
    !state.player ||
    state.player.hp <= 0 ||
    !state.enemy ||
    state.enemy.currentHp <= 0
  ) {

    return false;

  }

  const stats = getPlayerStats();

  if (!stats || stats.extraAttackChance <= 0) {

    return false;

  }

  return Math.random() < stats.extraAttackChance;

}


// ==================== 플레이어 공격 ====================

export function playerAttack(isExtraAttack = false) {

  if (
    state.phase !== "combat" ||
    !state.player ||
    !state.enemy ||
    state.player.hp <= 0 ||
    state.enemy.currentHp <= 0
  ) {

    return null;

  }


  // ==================== 최종 능력치 조회 ====================

  const stats = getPlayerStats();

  if (!stats) {

    return null;

  }


  // ==================== 기본 공격 계산 ====================

  // 전사 : ATK 100%
  // 도적 : ATK 60%
  // 마법사 : ATK 40% + AP 20%
  //
  // 전투 숙련, 광전사의 투지 등은
  // state.js에서 기본 공격 피해량에 반영

  const result = calculateDamage(

    stats.basicAttackDamage,

    stats.crit,

    stats.critMultiplier,

    COMBAT_CONFIG.playerDamageRandomMin,

    COMBAT_CONFIG.playerDamageRandomMax

  );


  // ==================== 특수 아이템 피해 증감 ====================

  const originalDamage = result.damage;

  // 중간 절삭을 방지하기 위해
  // 소수점이 유지된 피해량 사용

  result.damage = applyDamageBonus(
    result.rawDamage,
    stats
  );

  const bonusDamage =
    result.damage - originalDamage;


  // ==================== 기본 공격 피해 적용 ====================

  const beforeHp = state.enemy.currentHp;

  state.enemy.currentHp = Math.max(
    0,
    state.enemy.currentHp - result.damage
  );

  const actualDamage =
    beforeHp - state.enemy.currentHp;


  // ==================== 빛나는 칼날 추가 피해 ====================

  const shiningBladeDamage = applyShiningBlade();


  // ==================== 패시브 추가 피해 ====================

  let passiveExtraDamage = 0;

  let magicBurstDamage = 0;

  let magicBurstHits = [];

  // 기존 이벤트 호환용
  // 최후의 일격 추가 피해는 삭제

  const lastStrikeDamage = 0;


  // ==================== 마법사 : 마력 폭발 ====================

  if (
    state.classKey === "mage" &&
    state.enemy.currentHp > 0
  ) {

    magicBurstHits = applyMagicBurst(stats);

    magicBurstDamage = magicBurstHits.reduce(

      (sum, hit) => sum + hit.damage,

      0

    );

    passiveExtraDamage += magicBurstDamage;

  }


  // ==================== 흡혈 효과 ====================

  // 기본 공격으로 입힌 실제 피해만 적용
  // 마력 폭발 및 빛나는 칼날 피해는 제외

  const healed = applyLifesteal(
    actualDamage
  );


  // ==================== 공격 결과 ====================

  return {

    attacker: "player",

    target: state.enemy.name,

    damage: result.damage,

    originalDamage,

    bonusDamage,

    actualDamage,

    critical: result.critical,

    // 이번 공격의 피해량 난수

    randomMultiplier: result.randomMultiplier,

    // 사냥하는 말벌 적용 여부

    huntingBonusActive:
      stats.lowEnemyHpCritBonus > 0,

    // 조건부 패시브 발동 여부

    berserkActive:
      stats.isBerserk,

    lastStrikeActive:
      stats.isLastStrike,

    passiveExtraDamage,

    shiningBladeDamage,

    magicBurstDamage,

    magicBurstHits,

    lastStrikeDamage,

    totalDamage:
      actualDamage + shiningBladeDamage + passiveExtraDamage,

    isExtraAttack,

    healed,

    remainingHp: state.enemy.currentHp,

    defeated: state.enemy.currentHp === 0,

    effect: createAttackEffect(
      "player",
      result.critical
    )

  };

}


// ==================== 몬스터 공격 ====================

export function enemyAttack() {

  if (
    state.phase !== "combat" ||
    !state.player ||
    !state.enemy ||
    state.player.hp <= 0 ||
    state.enemy.currentHp <= 0
  ) {

    return null;

  }


  // ==================== 피격 전 능력치 조회 ====================

  // 순결의 방패와 광전사의 투지는
  // 공격을 받기 직전 생명력 기준으로 판정

  const stats = getPlayerStats();

  if (!stats) {

    return null;

  }


  // ==================== 몬스터 공격 피해 계산 ====================

  const result = calculateDamage(

    state.enemy.atk,

    getEnemyCritChance(),

    COMBAT_CONFIG.baseCritMultiplier,

    COMBAT_CONFIG.enemyDamageRandomMin,

    COMBAT_CONFIG.enemyDamageRandomMax

  );


  // ==================== 수호자의 망토 판정 ====================

  const guarded = rollGuard(stats);


  // ==================== 피해 감소 전 피해량 ====================

  const originalDamage = result.damage;

  // 기존 기본 공격 최소 피해량 1 유지
  // 실제 피해 감소 이전에는 소수점 유지

  const rawDamage = Math.max(
    1,
    result.rawDamage
  );


  // ==================== 고정 피해 감소 ====================

  const flatDamageReduction =
    calculateFlatDamageReduction(
      rawDamage,
      stats
    );


  // ==================== 비율 피해 감소 ====================

  const totalReduction = getTotalDamageReduction(
    result.critical,
    guarded,
    stats
  );


  // ==================== 최종 피해량 ====================

  const finalDamage = applyDamageReduction(

    rawDamage,

    result.critical,

    guarded,

    stats

  );

  const reducedDamage = Math.max(
    0,
    originalDamage - finalDamage
  );


  // ==================== 수호자의 망토 실제 기여량 ====================

  const damageWithoutGuard = guarded

    ? applyDamageReduction(

        rawDamage,

        result.critical,

        false,

        stats

      )

    : finalDamage;

  const guardReducedDamage = Math.max(
    0,
    damageWithoutGuard - finalDamage
  );


  // ==================== 플레이어 피격 ====================

  const beforeHp = state.player.hp;

  state.player.hp = Math.max(
    0,
    state.player.hp - finalDamage
  );

  const actualDamage =
    beforeHp - state.player.hp;


  // ==================== 가시 장갑 ====================

  // 피해량이 0이어도 피격으로 판정
  // 기존 반사 효과 유지

  const reflected = applyReflection();


  // ==================== 전사 패시브 : 응징 ====================

  const counterDamage = applyCounterDamage();


  // ==================== 불사의 증표 ====================

  const reviveEvent = state.player.hp === 0

    ? tryRevive()

    : null;


  // ==================== 공격 결과 ====================

  return {

    attacker: "enemy",

    target: "player",

    damage: finalDamage,

    originalDamage,

    reducedDamage,

    actualDamage,

    critical: result.critical,

    // 이번 공격의 피해량 난수

    randomMultiplier: result.randomMultiplier,

    // 고정 피해 감소량

    flatDamageReduction,

    // 수호자의 망토

    guarded,

    guardReducedDamage,

    guardDamageReduction:

      guarded

        ? stats.guardDamageReduction

        : 0,

    // 기존 비율 피해 감소율

    totalReduction,

    // 피해 완전 무효화 여부

    damageNullified:
      finalDamage === 0,

    // 반사 및 반격

    reflected,

    counterDamage,

    reviveEvent,

    remainingHp: state.player.hp,

    defeated: state.player.hp === 0,

    enemyDefeated: state.enemy.currentHp === 0,

    effect: createAttackEffect(
      "enemy",
      result.critical
    )

  };

}


// ==================== 전투 타이머 정지 ====================

export function stopBattle() {

  if (state.timer !== null) {

    clearInterval(state.timer);

    state.timer = null;

  }

}


// ==================== 전투 승리 ====================

export function winBattle() {

  if (
    state.phase !== "combat" ||
    !state.player ||
    !state.enemy ||
    state.enemy.currentHp !== 0 ||
    state.player.hp <= 0
  ) {

    return null;

  }

  stopBattle();


  // ==================== 골드 보상 ====================

  const baseGold = getClearGold(
    state.floor,
    state.enemy
  );

  const gold = grantGold(
    state,
    baseGold
  );

  const bonusGold = gold - baseGold;


  // ==================== 엘리트 패시브 포인트 ====================

  const passivePointsGranted = state.enemy.isElite

    ? grantElitePassivePoint(state)

    : 0;


  // ==================== 보상 선택지 ====================

  state.rerollCount = 0;

  state.rewards = drawRewards(
    state.floor,
    3,
    state.items,
    state.enemy
  );

  state.phase = "reward";


  // ==================== 클리어 메시지 ====================

  let message = bonusGold > 0

    ? `${state.floor}층 클리어! ` +
      `(+${gold}G, 금사의 반지 +${bonusGold}G)`

    : `${state.floor}층 클리어! (+${gold}G)`;

  if (passivePointsGranted > 0) {

    message +=
      ` / 패시브 포인트 +${passivePointsGranted}`;

  }


  // ==================== 전투 승리 결과 ====================

  return {

    type: "win",

    floor: state.floor,

    gold,

    baseGold,

    bonusGold,

    passivePointsGranted,

    rewards: state.rewards,

    isBoss: state.enemy.isBoss ?? false,

    isElite: state.enemy.isElite ?? false,

    effect: {
      target: "enemy",
      animation: "death",
      duration: EFFECT_CONFIG.deathDuration
    },

    message

  };

}


// ==================== 전투 패배 ====================

export function loseBattle() {

  if (
    state.phase !== "combat" ||
    !state.player ||
    state.player.hp !== 0
  ) {

    return null;

  }

  stopBattle();

  state.phase = "dead";

  state.rewards = [];

  return {

    type: "lose",

    floor: state.floor,

    highestFloor: state.floor - 1,

    effect: {
      target: "player",
      animation: "death",
      duration: EFFECT_CONFIG.deathDuration
    },

    message:
      `${state.floor}층에서 쓰러졌습니다.`

  };

}


// ==================== 전투 종료 판정 ====================

function checkBattleEnd(events) {


  // ==================== 플레이어 사망 우선 확인 ====================

  if (state.player.hp <= 0) {

    const reviveEvent = tryRevive();

    if (reviveEvent) {

      events.push(reviveEvent);

    } else {

      const event = loseBattle();

      if (event) {

        events.push(event);

      }

      return true;

    }

  }


  // ==================== 몬스터 사망 확인 ====================

  if (state.enemy.currentHp <= 0) {

    const event = winBattle();

    if (event) {

      events.push(event);

    }

    return true;

  }

  return false;

}


// ==================== 플레이어 공격 이벤트 생성 ====================

function appendPlayerAttackEvents(events, result) {

  if (!result) {

    return;

  }


  // ==================== 기본 공격 또는 연격 ====================

  events.push({

    type: "attack",

    ...result

  });


  // ==================== 특수 아이템 피해 증가 ====================

  if (result.bonusDamage > 0) {

    events.push({

      type: "damageBonus",

      target: "enemy",

      amount: result.bonusDamage,

      message:
        `피해 증가 효과: ` +
        `${result.bonusDamage} 추가 피해`

    });

  }


  // ==================== 특수 아이템 피해 감소 ====================

  if (result.bonusDamage < 0) {

    const amount = Math.abs(
      result.bonusDamage
    );

    events.push({

      type: "damagePenalty",

      target: "enemy",

      amount,

      message:
        `기본 공격 피해 감소: ` +
        `${amount} 피해 감소`

    });

  }


  // ==================== 빛나는 칼날 ====================

  if (result.shiningBladeDamage > 0) {

    events.push({
      type: "shiningBlade",
      target: "enemy",
      damage: result.shiningBladeDamage,
      message: `빛나는 칼날: ${result.shiningBladeDamage} 추가 피해`
    });

  }


  // ==================== 마법사 : 마력 폭발 ====================

  // 전체 연출 시간 100ms
  // 타격별 시간은 실제 타격 횟수에 따라 분배
  // 실제 연출은 render.js에서 처리

  const hits = result.magicBurstHits ?? [];

  const hitDuration = hits.length > 0

    ? EFFECT_CONFIG.magicBurstDuration / hits.length

    : 0;

  for (const hit of hits) {

    events.push({

      type: "magicBurst",

      target: "enemy",

      damage: hit.damage,

      hit: hit.hit,

      hitCount: hits.length,

      duration: hitDuration,

      totalDuration:
        EFFECT_CONFIG.magicBurstDuration,

      remainingHp: hit.remainingHp,

      defeated: hit.defeated,

      message:
        `마력 폭발 (${hit.hit}타): ` +
        `${hit.damage} 추가 피해`

    });

  }


  // ==================== 흡혈 회복 ====================

  if (result.healed > 0) {

    events.push({

      type: "lifesteal",

      target: "player",

      amount: result.healed,

      message:
        `흡혈의 반지: HP +${result.healed}`

    });

  }

}


// ==================== 몬스터 공격 이벤트 생성 ====================

function appendEnemyAttackEvents(events, result) {

  if (!result) {

    return;

  }


  // ==================== 몬스터 기본 공격 ====================

  events.push({

    type: "attack",

    ...result

  });


  // ==================== 수호자의 망토 ====================

  if (result.guarded) {

    events.push({

      type: "guard",

      target: "player",

      amount: result.guardReducedDamage,

      reduction: result.guardDamageReduction,

      effect: {

        target: "player",

        animation: "guard",

        duration: 250

      },

      message:
        `수호자의 망토 발동! ` +
        `피해 감소율 +32%p ` +
        `(${result.guardReducedDamage} 피해 감소)`

    });

  }


  // ==================== 피해 감소 ====================

  // 기존 전투 로그 형식 유지
  // 고정 및 비율 피해 감소량을 함께 제공

  if (result.reducedDamage > 0) {

    events.push({

      type: "damageReduction",

      target: "player",

      amount: result.reducedDamage,

      flatAmount: result.flatDamageReduction,

      message:
        `피해 감소 효과: ` +
        `${result.reducedDamage} 피해 감소`

    });

  }


  // ==================== 피해 무효화 ====================

  if (result.damageNullified) {

    events.push({

      type: "damageNullified",

      target: "player",

      message:
        "받는 피해를 완전히 무효화했습니다!"

    });

  }


  // ==================== 가시 장갑 ====================

  if (result.reflected > 0) {

    events.push({

      type: "reflection",

      target: "enemy",

      damage: result.reflected,

      message:
        `가시 장갑: ` +
        `${result.reflected} 반사 피해`

    });

  }


  // ==================== 전사 패시브 : 응징 ====================

  if (result.counterDamage > 0) {

    events.push({

      type: "counterAttack",

      target: "enemy",

      damage: result.counterDamage,

      message:
        `응징: ${result.counterDamage} 반격 피해`

    });

  }


  // ==================== 불사의 증표 ====================

  if (result.reviveEvent) {

    events.push(
      result.reviveEvent
    );

  }

}


// ==================== 전투 1회 판정 ====================

export function battleTick(
  now = performance.now()
) {

  const events = [];

  if (
    state.phase !== "combat" ||
    !state.player ||
    !state.enemy
  ) {

    return events;

  }


  // ==================== 기존 종료 조건 확인 ====================

  if (checkBattleEnd(events)) {

    return events;

  }


  // ==================== 플레이어 공격 ====================

  const playerInterval = getPlayerAttackInterval();

  if (
    now - state.lastPlayerAttack >= playerInterval
  ) {

    // 초과 경과 시간을 버리지 않고 이월
    // 기존 now 대입 방식으로 인한 공속 손실 방지

    state.lastPlayerAttack += playerInterval;

    const result = playerAttack();

    appendPlayerAttackEvents(
      events,
      result
    );

    if (checkBattleEnd(events)) {

      return events;

    }


    // ==================== 도적 패시브 : 연격 ====================

    if (result && canExtraAttack()) {

      events.push({

        type: "extraAttack",

        target: "enemy",

        message: "연격 발동! 추가 공격!"

      });


      // 추가 공격은 연격을 다시 발동시키지 않음
      // 별도의 피해량 난수 및 치명타 판정
      // 적의 현재 생명력을 기준으로 능력치 재계산

      const extraResult = playerAttack(true);

      appendPlayerAttackEvents(
        events,
        extraResult
      );

      if (checkBattleEnd(events)) {

        return events;

      }

    }

  }


  // ==================== 몬스터 공격 ====================

  const enemyInterval = getEnemyAttackInterval();

  if (
    now - state.lastEnemyAttack >= enemyInterval
  ) {

    // 몬스터도 동일하게 초과 경과 시간 이월

    state.lastEnemyAttack += enemyInterval;

    const result = enemyAttack();

    appendEnemyAttackEvents(
      events,
      result
    );

    if (checkBattleEnd(events)) {

      return events;

    }

  }

  return events;

}


// ==================== 전투 시작 및 재개 ====================

export function startBattle(
  onEvents = () => {}
) {

  if (
    state.phase !== "combat" ||
    !state.player ||
    !state.enemy
  ) {

    return false;

  }

  stopBattle();

  const now = performance.now();

  state.lastPlayerAttack = now;

  state.lastEnemyAttack = now;

  state.timer = setInterval(() => {

    const events = battleTick();

    if (events.length > 0) {

      onEvents(events);

    }

  }, BATTLE_CONFIG.tickInterval);

  return true;

}
