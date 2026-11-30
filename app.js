
"use strict";

require("dotenv").config();

const express = require("express");
const path = require("path");
const session = require("express-session");

const MySQLStore = require("express-mysql-session")(session);

// 기존 데이터베이스 연결 풀
const db = require("./db");


// ==================== 미들웨어 ====================

const { setUser } = require("./middleware/auth");


// ==================== 라우터 ====================

const authRouter = require("./routes/auth");
const communityRouter = require("./routes/community");
const leaderboardRouter = require("./routes/leaderboard");
const saveRouter = require("./routes/save");
const adminRouter = require("./routes/admin");


// ==================== 서버 설정 ====================

const app = express();

const PORT = Number(process.env.PORT || 3000);

const SESSION_MAX_AGE = 24 * 60 * 60 * 1000;


// ==================== 기본 설정 ====================

app.set("view engine", "ejs");

app.set("views", path.join(__dirname, "views"));

app.use(express.static(path.join(__dirname, "public")));

app.use(express.urlencoded({ extended: false }));

app.use(express.json());


// ==================== 프록시 설정 ====================

app.set("trust proxy", 1);


// ==================== MariaDB 세션 저장소 ====================

const sessionStore = new MySQLStore({

  // 만료된 세션 자동 삭제
  clearExpired: true,

  // 15분마다 만료 세션 검사
  checkExpirationInterval: 15 * 60 * 1000,

  // 세션 기본 유효 기간: 24시간
  expiration: SESSION_MAX_AGE,

  // 테이블은 관리자가 직접 생성
  createDatabaseTable: false,

  // 기존 게임 DB 연결 풀 유지
  endConnectionOnClose: false,

  // 세션 만료 시간 갱신 허용
  disableTouch: false,

  charset: "utf8mb4_bin",

  schema: {

    tableName: "sessions",

    columnNames: {

      session_id: "session_id",

      expires: "expires",

      data: "data"

    }

  }

}, db);


// ==================== 세션 설정 ====================

app.use(session({

  secret: process.env.SESSION_SECRET,

  store: sessionStore,

  resave: false,

  saveUninitialized: false,

  cookie: {

    httpOnly: true,

    sameSite: "lax",

    secure: process.env.NODE_ENV === "production",

    maxAge: SESSION_MAX_AGE

  }

}));


// ==================== 미들웨어 등록 ====================

app.use(setUser);


// ==================== 라우터 등록 ====================

app.use("/", authRouter);

app.use("/", communityRouter);

app.use("/", leaderboardRouter);

app.use("/", saveRouter);

app.use("/api/admin", adminRouter);


// ==================== 메인 페이지 ====================

app.get("/", (req, res) => {

  res.render("index");

});


// ==================== 서버 실행 ====================

async function startServer() {

  try {

    // 데이터베이스 연결 확인

    await db.query("SELECT 1");

    console.log("[DB] 데이터베이스 연결 성공");


    // 세션 저장소 초기화 확인

    await sessionStore.onReady();


    // 세션 테이블 및 조회 권한 확인

    await db.query(
      "SELECT session_id FROM sessions LIMIT 1"
    );

    console.log("[SESSION] DB 세션 저장소 연결 성공");


    // 모든 초기화 성공 후 서버 실행

    app.listen(PORT, "0.0.0.0", () => {

      console.log(`Open http://localhost:${PORT}`);

    });

  } catch (error) {

    console.error("[SERVER] 서버 초기화 실패:", error);

    process.exit(1);

  }

}

startServer();
