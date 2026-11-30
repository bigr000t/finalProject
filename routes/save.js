
"use strict";

const express = require("express");
const db = require("../db");
const { requireLogin } = require("../middleware/auth");


// ==================== 공통 게임 모듈 ====================

const {
  SAVE_VERSION,
  getMaxHp: getCurrentMaxHp,
  getEarnedPassivePoints: getCurrentEarnedPassivePoints
} = require("../public/js/game/state.js");

const {
  CLASSES,
  INITIAL_PASSIVE_POINTS,
  MAX_PASSIVE_LEVEL
} = require("../public/js/game/class.js");

const {
  SPECIAL_ITEMS,
  ITEM_CONFIG,
  getItemCount,
  isValidItems
} = require("../public/js/game/item.js");

const {
  ENEMY_GROWTH
} = require("../public/js/game/enemy.js");

const router = express.Router();


// ==================== 저장 설정 ====================

const MAX_ITEM_STACK = ITEM_CONFIG.maxStack;

const SPECIAL_ITEM_IDS = new Set(
  SPECIAL_ITEMS.map(item => item.id)
);

const CLASS_PASSIVES = Object.fromEntries(
  Object.entries(CLASSES).map(([key, data]) => [
    key,
    new Set(data.passives.map(passive => passive.id))
  ])
);

const ALLOWED_PHASES = [
  "combat",
  "reward",
  "shop"
];


// ==================== 공통 검증 ====================

function isObject(value) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
}

function isNonNegativeInteger(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function getClearedFloor(data) {
  return data.phase === "combat"
    ? data.floor - 1
    : data.floor;
}

function getEarnedPassivePoints(floor, legacy = false) {
  const earned = getCurrentEarnedPassivePoints(floor);

  return legacy
    ? Math.max(0, earned - INITIAL_PASSIVE_POINTS)
    : earned;
}


// ==================== 저장 거부 로그 ====================

function logRejectedSave(userId, data, reason, action) {
  console.warn(
    `[게임 저장 거부] ${new Date().toISOString()} ` +
    `작업: ${action}, 사용자: ${userId}, ` +
    `층수: ${Number.isSafeInteger(data?.floor) ? data.floor : "?"}, ` +
    `${reason}`
  );
}


// ==================== 관리자 저장 제외 ====================

function skipAdminSave(req, res, next) {
  if (req.authUser.role !== "admin") {
    return next();
  }

  res.set("Cache-Control", "no-store");

  if (req.method === "GET") {
    return res.json({
      success: true,
      save: null,
      skipped: true
    });
  }

  if (req.method === "POST") {
    return res.json({
      success: true,
      saved: false,
      skipped: true,
      message: "관리자 계정은 게임을 저장하지 않습니다."
    });
  }

  return res.json({
    success: true,
    deleted: false,
    skipped: true,
    message: "관리자 계정의 저장 데이터는 변경하지 않습니다."
  });
}


// ==================== 과거 HP 계산식 ====================

// 이전 저장 데이터 호환 전용.
// 현재 게임의 능력치 계산에는 사용하지 않는다.

function getHistoricalMaxHp(
  data,
  legacyPassive = false,
  crownRule = "intermediate"
) {
  const items = data.items ?? {};
  const passives = data.passives ?? {};

  const passiveHp =
    data.classKey === "warrior"
      ? (legacyPassive ? 0.03 : 0.04) *
        (passives.warrior_iron_body ?? 0)
      : 0;

  let itemHp = 0;
  let itemPenalty = 0;
  let floorBonus = 0;
  let crown = 1;


  // ==================== 이전 오만의 왕관 ====================

  if (getItemCount(items, "arroganceCrown") > 0) {

    let disabledCount = 0;

    for (const id of SPECIAL_ITEM_IDS) {
      if (id !== "arroganceCrown") {
        disabledCount += getItemCount(items, id);
      }
    }

    if (crownRule === "legacy") {
      crown = 1.16 + disabledCount * 0.04;
    } else {
      crown = 1.32 + disabledCount * 0.016;
    }

  } else {


    // ==================== 크리스탈 하트 ====================

    itemHp += [
      0, 0.06, 0.12, 0.18
    ][getItemCount(items, "crystalHeart")];


    // ==================== 무거운 갑주 ====================

    itemHp += [
      0, 0.18, 0.36, 0.54
    ][getItemCount(items, "heavyArmor")];


    // ==================== 최상급 생명력 비급서 ====================

    floorBonus = Math.floor(
      data.floor *
      [
        0, 0.30, 0.60, 0.90
      ][getItemCount(items, "supremeHpBook")] +
      1e-9
    );


    // ==================== 최대 생명력 감소 ====================

    const penaltyItems = [
      "madnessMask",
      "forbiddenGrimoire",
      "bloodthirstySword"
    ];

    for (const id of penaltyItems) {
      itemPenalty += [
        0, 0.125, 0.25, 0.375
      ][getItemCount(items, id)];
    }
  }


  // ==================== 이전 최대 생명력 ====================

  const multiplier =
    1 +
    passiveHp +
    itemHp -
    itemPenalty;

  if (multiplier <= 0) {
    return 0;
  }

  return Math.max(
    0,
    Math.floor(
      (data.player.base.hp + floorBonus) *
      multiplier *
      crown +
      1e-9
    )
  );
}


// ==================== 리더보드 스냅샷 검증 ====================

function isValidLeaderboardSnapshot(
  snapshot,
  data,
  legacy = false
) {

  // 기존 저장 데이터 호환

  if (snapshot == null) {
    return true;
  }

  if (
    !isObject(snapshot) ||
    snapshot.classKey !== data.classKey
  ) {
    return false;
  }

  if (
    !Number.isSafeInteger(snapshot.floor) ||
    snapshot.floor < 1 ||
    snapshot.floor !== getClearedFloor(data)
  ) {
    return false;
  }

  const build = snapshot.build;

  if (
    !isObject(build) ||
    !isObject(build.final_stats) ||
    !Array.isArray(build.special_items) ||
    !Array.isArray(build.passives)
  ) {
    return false;
  }


  // ==================== 최종 능력치 ====================

  const statKeys = [
    "maxHp",
    "atk",
    "ap",
    "spd",
    "crit",
    "critDamage"
  ];

  for (const key of statKeys) {
    const value = build.final_stats[key];

    if (!Number.isFinite(value) || value < 0) {
      return false;
    }
  }

  if (
    build.final_stats.maxHp <= 0 ||
    build.final_stats.spd < 0.1 ||
    build.final_stats.crit > 100
  ) {
    return false;
  }


  // ==================== 특수 아이템 ====================

  if (
    build.special_items.length >
    SPECIAL_ITEM_IDS.size
  ) {
    return false;
  }

  const ownedItems = new Set();

  for (const item of build.special_items) {
    if (!isObject(item)) {
      return false;
    }

    if (
      !SPECIAL_ITEM_IDS.has(item.id) ||
      ownedItems.has(item.id)
    ) {
      return false;
    }

    if (
      typeof item.name !== "string" ||
      item.name.length === 0 ||
      item.name.length > 100
    ) {
      return false;
    }

    if (
      !Number.isSafeInteger(item.count) ||
      item.count < 1 ||
      item.count > MAX_ITEM_STACK
    ) {
      return false;
    }

    if (
      item.id === "arroganceCrown" &&
      item.count !== MAX_ITEM_STACK
    ) {
      return false;
    }

    ownedItems.add(item.id);
  }


  // ==================== 클래스 패시브 ====================

  const allowed = CLASS_PASSIVES[data.classKey];

  if (build.passives.length > allowed.size) {
    return false;
  }

  const ownedPassives = new Set();

  let spent = 0;

  for (const passive of build.passives) {

    if (!isObject(passive)) {
      return false;
    }

    if (
      !allowed.has(passive.id) ||
      ownedPassives.has(passive.id)
    ) {
      return false;
    }

    if (
      typeof passive.name !== "string" ||
      passive.name.length === 0 ||
      passive.name.length > 100
    ) {
      return false;
    }

    if (
      !Number.isInteger(passive.level) ||
      passive.level < 1 ||
      passive.level > MAX_PASSIVE_LEVEL
    ) {
      return false;
    }

    ownedPassives.add(passive.id);

    spent += passive.level;
  }

  return spent <= getEarnedPassivePoints(
    snapshot.floor,
    legacy
  );
}


// ==================== 저장 데이터 검증 ====================

// 현재 게임의 능력치 및 데이터는
// 클라이언트와 동일한 공통 모듈을 사용한다.
//
// 과거 계산식은 기존 저장 데이터 호환 시에만 사용한다.
//
// 반환값:
// null   = 정상
// string = 저장 거부 사유

function getSaveError(
  data,
  {
    legacy = false,
    crownRule = null
  } = {}
) {

  if (!isObject(data)) {
    return "저장 데이터 없음";
  }


  // ==================== 저장 버전 ====================

  if (data.version !== SAVE_VERSION) {
    return `저장 버전 불일치: ${data.version}`;
  }


  // ==================== 클래스 및 진행 상태 ====================

  if (!Object.hasOwn(CLASS_PASSIVES, data.classKey)) {
    return "잘못된 클래스";
  }

  if (!ALLOWED_PHASES.includes(data.phase)) {
    return `잘못된 진행 상태: ${data.phase}`;
  }


  // ==================== 기본 진행 데이터 ====================

  if (
    !Number.isSafeInteger(data.floor) ||
    data.floor < 1
  ) {
    return "잘못된 층수";
  }

  if (!isNonNegativeInteger(data.gold)) {
    return "잘못된 골드";
  }

  if (!isNonNegativeInteger(data.rerollCount)) {
    return "잘못된 리롤 횟수";
  }

  if (!isNonNegativeInteger(data.passivePoints)) {
    return "잘못된 패시브 포인트";
  }


  // ==================== 패시브 검증 ====================

  if (!isObject(data.passives)) {
    return "잘못된 패시브 데이터";
  }

  let spent = 0;

  const allowed = CLASS_PASSIVES[data.classKey];

  for (const [id, level] of Object.entries(data.passives)) {

    if (!allowed.has(id)) {
      return `허용되지 않은 패시브: ${id}`;
    }

    if (
      !Number.isInteger(level) ||
      level < 1 ||
      level > MAX_PASSIVE_LEVEL
    ) {
      return `잘못된 패시브 레벨: ${id}`;
    }

    spent += level;
  }


  // ==================== 패시브 포인트 총량 ====================

  const earned = getEarnedPassivePoints(
    getClearedFloor(data),
    legacy
  );

  if (spent + data.passivePoints !== earned) {
    return (
      `패시브 포인트 불일치: ` +
      `사용 ${spent}, ` +
      `보유 ${data.passivePoints}, ` +
      `획득 가능 ${earned}`
    );
  }


  // ==================== 특수 아이템 ====================

  if (
    data.items !== undefined &&
    !isValidItems(data.items)
  ) {
    return "잘못된 특수 아이템 데이터";
  }


  // ==================== 플레이어 데이터 ====================

  if (
    !isObject(data.player) ||
    !isObject(data.player.base)
  ) {
    return "플레이어 데이터 없음";
  }

  const statKeys = [
    "hp",
    "atk",
    "ap",
    "spd",
    "crit"
  ];

  for (const key of statKeys) {

    const value = data.player.base[key];

    if (!Number.isFinite(value) || value < 0) {
      return `잘못된 플레이어 능력치: ${key}`;
    }
  }

  if (
    data.player.base.hp <= 0 ||
    data.player.base.spd <= 0
  ) {
    return "잘못된 기본 HP 또는 SPD";
  }


  // ==================== 최대 생명력 ====================

  // 현재 규칙에서는 state.js의 getMaxHp() 사용.

  const maxHp = crownRule
    ? getHistoricalMaxHp(data, legacy, crownRule)
    : getCurrentMaxHp(data);

  if (
    !Number.isFinite(maxHp) ||
    maxHp <= 0
  ) {
    return "잘못된 최대 생명력";
  }


  // ==================== 현재 생명력 ====================

  if (
    !Number.isFinite(data.player.hp) ||
    data.player.hp <= 0 ||
    data.player.hp > maxHp
  ) {
    return `잘못된 현재 생명력: ${data.player.hp}/${maxHp}`;
  }


  // ==================== 몬스터 데이터 ====================

  const enemy = data.enemy;

  if (
    !isObject(enemy) ||
    !Number.isFinite(enemy.maxHp) ||
    !Number.isFinite(enemy.currentHp) ||
    enemy.maxHp <= 0 ||
    enemy.currentHp < 0 ||
    enemy.currentHp > enemy.maxHp
  ) {
    return "잘못된 몬스터 생명력";
  }

  if (
    !Number.isFinite(enemy.atk) ||
    enemy.atk < 0
  ) {
    return "잘못된 몬스터 공격력";
  }

  if (
    !Number.isFinite(enemy.spd) ||
    enemy.spd <= 0 ||
    enemy.spd > ENEMY_GROWTH.maxSpd
  ) {
    return "잘못된 몬스터 공격 속도";
  }

  if (
    !Number.isFinite(enemy.crit) ||
    enemy.crit < 0 ||
    enemy.crit > ENEMY_GROWTH.maxCrit
  ) {
    return "잘못된 몬스터 치명타 확률";
  }


  // ==================== 전투 상태 ====================

  if (
    data.phase === "combat" &&
    enemy.currentHp <= 0
  ) {
    return "전투 중 몬스터 사망 상태";
  }

  if (
    data.phase !== "combat" &&
    enemy.currentHp !== 0
  ) {
    return "클리어 후 몬스터 생존 상태";
  }


  // ==================== 보상 데이터 ====================

  if (
    !Array.isArray(data.rewards) ||
    data.rewards.length > 3
  ) {
    return "잘못된 보상 목록";
  }

  if (
    data.phase === "reward" &&
    data.rewards.length !== 3
  ) {
    return "보상 개수 불일치";
  }


  // ==================== 리더보드 스냅샷 ====================

  if (
    !isValidLeaderboardSnapshot(
      data.leaderboardSnapshot,
      data,
      legacy
    )
  ) {
    return "잘못된 리더보드 스냅샷";
  }

  return null;
}


// ==================== 기존 저장 데이터 호환 ====================

// 초기 패시브 포인트 지급 이전의 데이터 호환.
//
// DB에 이미 저장된 데이터에만 적용한다.
// POST 요청에는 적용하지 않는다.

function migrateLegacySave(data) {

  if (
    !isObject(data) ||
    data.version !== SAVE_VERSION ||
    !Object.hasOwn(CLASS_PASSIVES, data.classKey) ||
    !ALLOWED_PHASES.includes(data.phase) ||
    !Number.isSafeInteger(data.floor) ||
    data.floor < 1 ||
    !isObject(data.passives) ||
    !isNonNegativeInteger(data.passivePoints)
  ) {
    return data;
  }

  const levels = Object.values(data.passives);

  if (!levels.every(level =>
    Number.isInteger(level) &&
    level >= 1 &&
    level <= MAX_PASSIVE_LEVEL
  )) {
    return data;
  }

  const total =
    levels.reduce(
      (sum, level) => sum + level,
      0
    ) +
    data.passivePoints;


  // 초기 포인트가 이미 지급된 경우 중복 지급하지 않음.

  if (
    total !== getEarnedPassivePoints(
      getClearedFloor(data),
      true
    )
  ) {
    return data;
  }


  // 이전 규칙에서 유효했던 데이터만 변환.

  const compatible = [
    "legacy",
    "intermediate"
  ].some(crownRule =>
    getSaveError(data, {
      legacy: true,
      crownRule
    }) === null
  );

  if (!compatible) {
    return data;
  }


  // ==================== 기존 데이터 변환 ====================

  const migrated = {
    ...data,

    passivePoints:
      data.passivePoints +
      INITIAL_PASSIVE_POINTS,

    player: {
      ...data.player,

      base: {
        ...data.player.base,

        spd: CLASSES[data.classKey].base.spd
      }
    }
  };


  // 현재 최대 HP를 초과하는 경우에만 보정.

  const maxHp = getCurrentMaxHp(migrated);

  if (
    Number.isFinite(maxHp) &&
    maxHp > 0
  ) {
    migrated.player.hp = Math.min(
      migrated.player.hp,
      maxHp
    );
  }

  return migrated;
}


// ==================== 오만의 왕관 저장 데이터 호환 ====================

// 이전 왕관 배율:
// 최초 규칙: 1.16 + 아이템 수 × 0.04
// 중간 규칙: 1.32 + 아이템 수 × 0.016
//
// 현재 배율은 item.js에서 직접 가져온다.
//
// 기존 공식에서 유효했던 데이터만 보정한다.
// 다른 능력치 및 아이템은 변경하지 않는다.

function migrateCrownHp(data) {

  if (
    !isObject(data) ||
    !isObject(data.player) ||
    !isObject(data.player.base) ||
    !isObject(data.passives) ||
    !isValidItems(data.items) ||
    getItemCount(data.items, "arroganceCrown") === 0 ||
    !Number.isFinite(data.player.hp) ||
    !Number.isFinite(data.player.base.hp) ||
    data.player.base.hp <= 0 ||
    !Number.isSafeInteger(data.floor) ||
    data.floor < 1 ||
    !Object.hasOwn(CLASS_PASSIVES, data.classKey)
  ) {
    return data;
  }


  // ==================== 현재 최대 생명력 ====================

  const maxHp = getCurrentMaxHp(data);

  if (
    !Number.isFinite(maxHp) ||
    maxHp <= 0 ||
    data.player.hp <= maxHp
  ) {
    return data;
  }


  // ==================== 이전 왕관 규칙 검증 ====================

  const compatible = [
    "intermediate",
    "legacy"
  ].some(crownRule =>
    getSaveError(data, {
      crownRule
    }) === null
  );

  if (!compatible) {
    return data;
  }


  // ==================== 현재 생명력 보정 ====================

  return {
    ...data,

    player: {
      ...data.player,
      hp: maxHp
    }
  };
}


// ==================== 게임 불러오기 ====================

router.get(
  "/api/save",
  requireLogin,
  skipAdminSave,

  async (req, res) => {

    try {

      const userId = req.authUser.id;

      const [rows] = await db.execute(
        `
        SELECT save_data, updated_at
        FROM game_saves
        WHERE user_id = ?
        `,
        [userId]
      );

      res.set("Cache-Control", "no-store");

      if (rows.length === 0) {

        return res.json({
          success: true,
          save: null
        });
      }

      const row = rows[0];

      const data =
        typeof row.save_data === "string"
          ? JSON.parse(row.save_data)
          : row.save_data;


      // ==================== 저장 버전 확인 ====================

      if (!data || data.version !== SAVE_VERSION) {

        return res.json({
          success: true,
          save: null,

          message:
            "이전 버전의 저장 데이터입니다. " +
            "새로운 도전을 시작해주세요."
        });
      }


      // ==================== 기존 저장 데이터 호환 ====================

      const normalized = migrateCrownHp(
        migrateLegacySave(data)
      );


      // ==================== 저장 데이터 검증 ====================

      const error = getSaveError(normalized);

      if (error) {

        logRejectedSave(
          userId,
          normalized,
          error,
          "GET"
        );

        return res.json({
          success: true,
          save: null,
          message: "호환되지 않는 저장 데이터입니다."
        });
      }


      // ==================== 저장 데이터 반환 ====================

      return res.json({
        success: true,
        save: normalized,
        updatedAt: row.updated_at
      });

    } catch (error) {

      console.error(
        "게임 불러오기 오류:",
        error
      );

      return res.status(500).json({
        success: false,
        message: "게임을 불러오지 못했습니다."
      });
    }
  }
);


// ==================== 게임 저장 ====================

router.post(
  "/api/save",
  requireLogin,
  skipAdminSave,

  async (req, res) => {

    try {

      const userId = req.authUser.id;

      const original = req.body;


      // 이전 왕관 수치를 사용하는 브라우저 세션 호환.
      //
      // 초기 패시브 포인트 보충은 POST에 적용하지 않음.

      const data = migrateCrownHp(original);


      // ==================== 저장 데이터 검증 ====================

      const error = getSaveError(data);

      if (error) {

        logRejectedSave(
          userId,
          data,
          error,
          "POST"
        );

        return res.status(400).json({
          success: false,
          message: "잘못된 저장 데이터입니다."
        });
      }


      // ==================== 이전 왕관 HP 보정 로그 ====================

      if (data !== original) {

        console.warn(
          `[왕관 HP 호환 보정] ` +
          `사용자: ${userId}, ` +
          `층수: ${data.floor}, ` +
          `HP: ${original.player.hp} -> ${data.player.hp}`
        );
      }


      // ==================== 데이터베이스 저장 ====================

      const saveData = JSON.stringify(data);

      await db.execute(
        `
        INSERT INTO game_saves (
          user_id,
          save_data
        )
        VALUES (?, ?)

        ON DUPLICATE KEY UPDATE
          save_data = ?,
          updated_at = CURRENT_TIMESTAMP
        `,
        [
          userId,
          saveData,
          saveData
        ]
      );


      // ==================== 저장 성공 ====================

      console.log(
        `[게임 저장 성공] ` +
        `사용자: ${userId}, ` +
        `층수: ${data.floor}, ` +
        `상태: ${data.phase}, ` +
        `버전: ${data.version}`
      );

      return res.json({
        success: true,
        message: "게임이 저장되었습니다."
      });

    } catch (error) {

      console.error(
        "게임 저장 오류:",
        error
      );

      return res.status(500).json({
        success: false,
        message: "게임을 저장하지 못했습니다."
      });
    }
  }
);


// ==================== 저장 데이터 삭제 ====================

router.delete(
  "/api/save",
  requireLogin,
  skipAdminSave,

  async (req, res) => {

    try {

      const userId = req.authUser.id;

      await db.execute(
        `
        DELETE FROM game_saves
        WHERE user_id = ?
        `,
        [userId]
      );

      console.log(
        `[게임 저장 삭제] 사용자: ${userId}`
      );

      return res.json({
        success: true,
        message: "저장 데이터가 삭제되었습니다."
      });

    } catch (error) {

      console.error(
        "게임 저장 삭제 오류:",
        error
      );

      return res.status(500).json({
        success: false,
        message: "저장 데이터를 삭제하지 못했습니다."
      });
    }
  }
);


// ==================== 라우터 내보내기 ====================

module.exports = router;
