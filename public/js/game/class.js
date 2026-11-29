
"use strict";


// ==================== 초기 설정 ====================

export const INITIAL_STAT_POINTS = 12;

export const INITIAL_PASSIVE_POINTS = 1;

export const MAX_PASSIVE_LEVEL = 3;


// ==================== 클래스 데이터 ====================

export const CLASSES = {

  // ==================== 전사 ====================

  warrior: {

    name: "전사",

    image: "/images/class00.png",

    base: {
      hp: 160,
      atk: 19,
      ap: 10,
      spd: 0.8,
      crit: 0.05
    },

    // 기본 공격 피해 계수

    basicAttack: {
      atkRatio: 1.0,
      apRatio: 0
    },

    passives: [

      // ==================== 강철의 육체 ====================

      {
        id: "warrior_iron_body",
        name: "강철의 육체",
        desc: "레벨당 최대 생명력 4% 증가",

        effects: [

          {
            type: "percentHp",
            amount: 0.04
          }

        ]
      },


      // ==================== 응징 ====================

      {
        id: "warrior_retribution",
        name: "응징",
        desc: "레벨당 공격력 20% 감소. 피격 시 기본 피해 5와 최대 생명력 및 주문력에 비례하는 반격 피해를 가함",

        effects: [

          {
            type: "percentAtkPenalty",
            amount: 0.20
          },

          // 최초 해금 시 한 번만 적용

          {
            type: "counterBaseDamage",
            amount: 5,
            once: true
          },

          {
            type: "counterHpRatio",
            amount: 0.05
          },

          {
            type: "counterApRatio",
            amount: 0.35
          }

        ]
      },


      // ==================== 불굴의 의지 ====================

      {
        id: "warrior_indomitable",
        name: "불굴의 의지",
        desc: "기본 피해 감소량 5에 받는 피해와 자신의 주문력/공격력 비율에 비례하는 피해 감소량을 추가. 최대 생명력의 10%까지 감소",

        effects: [

          // 최초 해금 시 한 번만 적용

          {
            type: "indomitableBaseReduction",
            amount: 5,
            once: true
          },

          // 받는 피해 × AP / ATK × 레벨

          {
            type: "indomitableDamageRatio",
            amount: 1
          },

          // 최대 생명력 기반 고정 상한

          {
            type: "indomitableHpCapRatio",
            amount: 0.10,
            once: true
          }

        ]
      },


      // ==================== 광전사의 투지 ====================

      {
        id: "warrior_berserk",
        name: "광전사의 투지",
        desc: "레벨당 주문력 10% 감소. 생명력 50% 이하에서 기본 공격 피해 10% 증가 및 공격력의 5%만큼 받는 피해 감소",

        effects: [

          // 상시 주문력 감소

          {
            type: "percentApPenalty",
            amount: 0.10
          },

          // 발동 체력 조건

          {
            type: "berserkHpThreshold",
            amount: 0.50,
            once: true
          },

          // 기본 공격 피해 증가

          {
            type: "lowHpBasicAttackDamageBonus",
            amount: 0.10
          },

          // 공격력 기반 고정 피해 감소

          {
            type: "lowHpAtkDamageReduction",
            amount: 0.05
          },

          // 최대 생명력 5% 고정 상한

          {
            type: "lowHpDamageReductionCap",
            amount: 0.05,
            once: true
          }

        ]
      },


      // ==================== 최후의 일격 ====================

      {
        id: "warrior_last_strike",
        name: "최후의 일격",
        desc: "레벨당 주문력 15% 감소. 생명력 25% 이하에서 치명타 확률 25%p 및 치명타 피해 배율 0.1 증가",

        effects: [

          // 상시 주문력 감소

          {
            type: "percentApPenalty",
            amount: 0.15
          },

          // 발동 체력 조건

          {
            type: "lastStrikeHpThreshold",
            amount: 0.25,
            once: true
          },

          {
            type: "lowHpCritBonus",
            amount: 0.25
          },

          {
            type: "lowHpCritDamageBonus",
            amount: 0.10
          }

        ]
      }

    ]

  },


  // ==================== 도적 ====================

  rogue: {

    name: "도적",

    image: "/images/class01.png",

    base: {
      hp: 130,
      atk: 20,
      ap: 10,
      spd: 1.6,
      crit: 0.08
    },

    // 기본 공격 피해 계수

    basicAttack: {
      atkRatio: 0.60,
      apRatio: 0
    },

    passives: [

      // ==================== 전투 숙련 ====================

      {
        id: "rogue_mastery",
        name: "전투 숙련",
        desc: "레벨당 기본 공격 피해 16% 증가",

        effects: [

          {
            type: "basicAttackDamageBonus",
            amount: 0.16
          }

        ]
      },


      // ==================== 신속 ====================

      {
        id: "rogue_swiftness",
        name: "신속",
        desc: "레벨당 공격 속도 0.36 증가. 치명타 확률 24%p 및 치명타 피해 배율 0.36 감소",

        effects: [

          {
            type: "flatSpd",
            amount: 0.36
          },

          {
            type: "critPenalty",
            amount: 0.24
          },

          {
            type: "critDamagePenalty",
            amount: 0.36
          }

        ]
      },


      // ==================== 연격 ====================

      {
        id: "rogue_double_strike",
        name: "연격",
        desc: "기본 공격 시 3%의 확률로 추가 공격. 레벨당 추가 공격 확률 10%p 증가",

        effects: [

          // 최초 해금 보너스

          {
            type: "extraAttackChance",
            amount: 0.03,
            once: true
          },

          {
            type: "extraAttackChance",
            amount: 0.10
          }

        ]
      },


      // ==================== 급소 포착 ====================

      {
        id: "rogue_weakness",
        name: "급소 포착",
        desc: "기본 치명타 확률 6%p 증가. 레벨당 주문력의 0.09%만큼 치명타 확률 증가",

        effects: [

          // 최초 해금 보너스

          {
            type: "flatCrit",
            amount: 0.06,
            once: true
          },

          // 주문력 기반 치명타 확률 증가

          {
            type: "apCritBonus",
            amount: 0.0009
          }

        ]
      },


      // ==================== 암살 ====================

      {
        id: "rogue_assassination",
        name: "암살",
        desc: "레벨당 최대 공격 속도 0.9 감소 및 치명타 피해 배율 0.24 증가",

        effects: [

          {
            type: "maxSpdPenalty",
            amount: 0.90
          },

          {
            type: "critDamageBonus",
            amount: 0.24
          }

        ]
      }

    ]

  },


  // ==================== 마법사 ====================

  mage: {

    name: "마법사",

    image: "/images/class02.png",

    base: {
      hp: 110,
      atk: 10,
      ap: 30,
      spd: 1.0,
      crit: 0.05
    },

    // 기본 공격 피해 계수

    basicAttack: {
      atkRatio: 0.40,
      apRatio: 0.20
    },

    passives: [

      // ==================== 마력 증폭 ====================

      {
        id: "mage_amplification",
        name: "마력 증폭",
        desc: "레벨당 주문력 4% 증가",

        effects: [

          {
            type: "percentAp",
            amount: 0.04
          }

        ]
      },


      // ==================== 마력 강화 ====================

      {
        id: "mage_enhancement",
        name: "마력 강화",
        desc: "기본 공격력 12 증가. 레벨당 공격력 64% 증가 및 최대 공격 속도 1.2 감소",

        effects: [

          // 최초 해금 보너스

          {
            type: "flatAtk",
            amount: 12,
            once: true
          },

          {
            type: "percentAtk",
            amount: 0.64
          },

          {
            type: "maxSpdPenalty",
            amount: 1.20
          }

        ]
      },


      // ==================== 마력 전환 ====================

      {
        id: "mage_conversion",
        name: "마력 전환",
        desc: "기본 공격력 12 증가. 레벨당 주문력의 48%만큼 공격력 증가",

        effects: [

          // 최초 해금 보너스

          {
            type: "flatAtk",
            amount: 12,
            once: true
          },

          {
            type: "apToAtkRatio",
            amount: 0.48
          }

        ]
      },


      // ==================== 마력 순환 ====================

      {
        id: "mage_circulation",
        name: "마력 순환",
        desc: "기본 공격 속도 0.24 증가. 레벨당 주문력의 0.24%만큼 공격 속도 증가 및 공격력 12% 감소",

        effects: [

          // 최초 해금 보너스

          {
            type: "flatSpd",
            amount: 0.24,
            once: true
          },

          {
            type: "apSpdBonus",
            amount: 0.0024
          },

          {
            type: "percentAtkPenalty",
            amount: 0.12
          }

        ]
      },


      // ==================== 마력 폭발 ====================

      {
        id: "mage_magic_burst",
        name: "마력 폭발",
        desc: "레벨당 공격력 16% 감소. 기본 공격 시 2 + 주문력의 24%만큼 추가 마법 피해를 2 / 4 / 6회 가함",

        effects: [

          // 상시 공격력 감소

          {
            type: "percentAtkPenalty",
            amount: 0.16
          },

          // 타격당 기본 추가 피해

          {
            type: "attackApBaseDamage",
            amount: 2,
            once: true
          },

          // 타격당 주문력 계수

          {
            type: "attackApRatio",
            amount: 0.24,
            once: true
          },

          // 레벨별 추가 타격 횟수

          {
            type: "attackApHits",
            amounts: [2, 4, 6]
          }

        ]
      }

    ]

  }

};


// ==================== 클래스 조회 ====================

export function getClass(classKey) {

  if (!Object.hasOwn(CLASSES, classKey)) {

    throw new Error(
      "존재하지 않는 클래스입니다."
    );

  }

  return CLASSES[classKey];

}


// ==================== 기본 공격 계수 조회 ====================

export function getBasicAttackRatios(classKey) {

  const classData = getClass(classKey);

  return {
    ...classData.basicAttack
  };

}


// ==================== 무작위 능력치 배분 ====================

export function randomStats() {

  const points = INITIAL_STAT_POINTS;

  const statTypes = [
    "hp",
    "atk",
    "ap"
  ];

  const result = {
    hp: 0,
    atk: 0,
    ap: 0
  };

  for (let i = 0; i < points; i++) {

    const index = Math.floor(
      Math.random() * statTypes.length
    );

    const stat = statTypes[index];

    result[stat]++;

  }

  return {
    hp: result.hp * 5,
    atk: result.atk,
    ap: result.ap
  };

}


// ==================== 플레이어 생성 ====================

export function createPlayer(classKey) {

  const classData = getClass(classKey);

  const roll = randomStats();

  const base = {

    ...classData.base,

    hp: classData.base.hp + roll.hp,

    atk: classData.base.atk + roll.atk,

    ap: classData.base.ap + roll.ap

  };

  return {
    base,
    hp: base.hp,
    roll
  };

}


// ==================== 패시브 목록 조회 ====================

export function getPassives(classKey) {

  return getClass(classKey).passives;

}


// ==================== 개별 패시브 조회 ====================

export function getPassive(classKey, passiveId) {

  const passives = getPassives(classKey);

  return passives.find(
    passive => passive.id === passiveId
  ) || null;

}


// ==================== 패시브 레벨 조회 ====================

export function getPassiveLevel(
  ownedPassives = {},
  passiveId
) {

  const level = ownedPassives?.[passiveId] ?? 0;

  if (!Number.isInteger(level)) {

    return 0;

  }

  return Math.max(
    0,
    Math.min(MAX_PASSIVE_LEVEL, level)
  );

}


// ==================== 초기 패시브 효과 ====================

export function createPassiveEffects() {

  return {

    // ==================== 공통 능력치 ====================

    percentHp: 0,

    flatAtk: 0,

    percentAtk: 0,

    percentAtkPenalty: 0,

    percentAp: 0,

    percentApPenalty: 0,

    flatSpd: 0,

    maxSpdPenalty: 0,

    flatCrit: 0,

    critPenalty: 0,

    critDamageBonus: 0,

    critDamagePenalty: 0,

    basicAttackDamageBonus: 0,


    // ==================== 전사 : 응징 ====================

    counterBaseDamage: 0,

    counterHpRatio: 0,

    counterApRatio: 0,


    // ==================== 전사 : 불굴의 의지 ====================

    indomitableBaseReduction: 0,

    indomitableDamageRatio: 0,

    indomitableHpCapRatio: 0,


    // ==================== 전사 : 광전사의 투지 ====================

    berserkHpThreshold: 0,

    lowHpBasicAttackDamageBonus: 0,

    lowHpAtkDamageReduction: 0,

    lowHpDamageReductionCap: 0,


    // ==================== 전사 : 최후의 일격 ====================

    lastStrikeHpThreshold: 0,

    lowHpCritBonus: 0,

    lowHpCritDamageBonus: 0,


    // ==================== 도적 ====================

    extraAttackChance: 0,

    apCritBonus: 0,


    // ==================== 마법사 ====================

    apToAtkRatio: 0,

    apSpdBonus: 0,

    attackApBaseDamage: 0,

    attackApRatio: 0,

    attackApHits: 0

  };

}


// ==================== 전체 패시브 효과 계산 ====================

export function getPassiveEffects(
  classKey,
  ownedPassives = {}
) {

  const effects = createPassiveEffects();

  if (
    !classKey ||
    !Object.hasOwn(CLASSES, classKey) ||
    !ownedPassives ||
    typeof ownedPassives !== "object" ||
    Array.isArray(ownedPassives)
  ) {

    return effects;

  }

  const passives = getPassives(classKey);

  for (const passive of passives) {

    const level = getPassiveLevel(
      ownedPassives,
      passive.id
    );

    // 미해금 패시브는 효과 없음

    if (level === 0) {

      continue;

    }

    for (const effect of passive.effects) {

      if (!Object.hasOwn(effects, effect.type)) {

        continue;

      }


      // ==================== 레벨별 지정 수치 ====================

      // 마력 폭발 타격 횟수 등
      // 배열에 정의된 레벨별 수치를 적용

      if (Array.isArray(effect.amounts)) {

        const amount =
          effect.amounts[level - 1] ?? 0;

        if (Number.isFinite(amount)) {

          effects[effect.type] += amount;

        }

        continue;

      }


      // ==================== 수치 유효성 확인 ====================

      if (!Number.isFinite(effect.amount)) {

        continue;

      }


      // ==================== 최초 해금 고정 효과 ====================

      // 기본 피해, 고정 능력치, 발동 조건,
      // 고정 상한, 타격당 계수 등에 적용
      // 패시브 레벨에 따라 중첩되지 않음

      if (effect.once === true) {

        effects[effect.type] += effect.amount;

        continue;

      }


      // ==================== 일반 패시브 효과 ====================

      // 레벨에 비례하여 합연산

      effects[effect.type] +=
        effect.amount * level;

    }

  }

  return effects;

}
