
# 데이터베이스 설계

## 1. 데이터베이스 개요

본 프로젝트는 MariaDB를 사용하여 사용자 계정, 게임 도전 기록,
게임 저장 데이터 및 커뮤니티 데이터를 관리한다.

모든 테이블은 InnoDB 스토리지 엔진과 utf8mb4 문자 인코딩을 사용하며,
기본 키와 외래 키를 통해 데이터의 참조 무결성을 유지한다.

| 항목 | 구성 |
| --- | --- |
| DBMS | MariaDB |
| 데이터베이스명 | finalProject |
| 스토리지 엔진 | InnoDB |
| 문자 인코딩 | utf8mb4 |
| 정렬 규칙 | utf8mb4_unicode_ci |
| 테이블 수 | 9개 |
| 외래 키 관계 | 10개 |

---

## 2. 테이블 구성

| 테이블명 | 설명 |
| --- | --- |
| users | 사용자 계정 정보 및 권한 관리 |
| runs | 사용자의 최고 게임 도전 기록 관리 |
| runs_archive | 과거 게임 도전 기록 보관 |
| game_saves | 사용자의 현재 게임 진행 상태 저장 |
| boards | 커뮤니티 게시판 분류 및 권한 관리 |
| posts | 커뮤니티 게시글 관리 |
| comments | 게시글 댓글 관리 |
| post_likes | 게시글 추천 관리 |
| post_reports | 게시글 신고 및 처리 상태 관리 |

---

## 3. 테이블별 컬럼 상세 설명

### 3-1. users (사용자 계정)

회원가입, 로그인 및 사용자 인증에 필요한 계정 정보를 저장하는 테이블이다.

| 컬럼명 | 자료형 | 제약 조건 | 설명 |
| --- | --- | --- | --- |
| id | INT | PK, NOT NULL, AUTO_INCREMENT | 사용자 고유 식별 번호 |
| username | VARCHAR(50) | NOT NULL, UNIQUE | 사용자 로그인 아이디 |
| password_hash | VARCHAR(255) | NOT NULL | 해시 처리된 비밀번호 |
| created_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 계정 생성 일시 |
| role | ENUM('user', 'admin') | NOT NULL, DEFAULT 'user' | 사용자 권한 |

### 3-2. runs (게임 도전 기록)

사용자의 최고 도달 층수와 최종 빌드 정보를 저장하는 테이블이다.

| 컬럼명 | 자료형 | 제약 조건 | 설명 |
| --- | --- | --- | --- |
| id | INT | PK, NOT NULL, AUTO_INCREMENT | 도전 기록 고유 번호 |
| user_id | INT | FK, NOT NULL, UNIQUE | 사용자 고유 번호 |
| highest_floor | INT | NOT NULL | 최고 도달 층수 |
| class_name | VARCHAR(50) | NOT NULL | 플레이어 직업 |
| created_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 기록 생성 일시 |
| final_stats | LONGTEXT | NULL, CHECK (JSON_VALID) | 최종 능력치 정보 |
| special_items | LONGTEXT | NULL, CHECK (JSON_VALID) | 획득한 특수 아이템 정보 |
| passives | LONGTEXT | NULL, CHECK (JSON_VALID) | 패시브 스킬 강화 정보 |

### 3-3. runs_archive (도전 기록 보관)

과거 도전 기록을 별도로 보관하는 테이블이다.

| 컬럼명 | 자료형 | 제약 조건 | 설명 |
| --- | --- | --- | --- |
| id | INT | PK, NOT NULL, AUTO_INCREMENT | 보관 기록 고유 번호 |
| user_id | INT | NOT NULL | 기록을 달성한 사용자 번호 |
| username | VARCHAR(50) | NOT NULL | 기록을 달성한 사용자 이름 |
| highest_floor | INT | NOT NULL | 최고 도달 층수 |
| class_name | VARCHAR(50) | NOT NULL | 플레이어 직업 |
| created_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 기록 생성 일시 |

### 3-4. game_saves (게임 저장 데이터)

사용자의 현재 게임 진행 상태를 JSON 형식으로 저장하는 테이블이다.

| 컬럼명 | 자료형 | 제약 조건 | 설명 |
| --- | --- | --- | --- |
| user_id | INT | PK, FK, NOT NULL | 사용자 고유 번호 |
| save_data | LONGTEXT | NOT NULL, CHECK (JSON_VALID) | 게임 진행 상태 |
| updated_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP, ON UPDATE CURRENT_TIMESTAMP | 마지막 저장 일시 |

### 3-5. boards (게시판)

커뮤니티의 게시판 분류 및 작성 권한을 관리하는 테이블이다.

| 컬럼명 | 자료형 | 제약 조건 | 설명 |
| --- | --- | --- | --- |
| id | INT | PK, NOT NULL, AUTO_INCREMENT | 게시판 고유 번호 |
| name | VARCHAR(50) | NOT NULL, UNIQUE | 게시판 이름 |
| admin_only | TINYINT(1) | NOT NULL, DEFAULT 0 | 관리자 전용 작성 여부 |
| sort_order | INT | NOT NULL, DEFAULT 0 | 게시판 정렬 순서 |
| created_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 게시판 생성 일시 |

### 3-6. posts (게시글)

커뮤니티에 등록된 게시글을 저장하는 테이블이다.

| 컬럼명 | 자료형 | 제약 조건 | 설명 |
| --- | --- | --- | --- |
| id | INT | PK, NOT NULL, AUTO_INCREMENT | 게시글 고유 번호 |
| user_id | INT | FK, NOT NULL | 작성자 고유 번호 |
| board_id | INT | FK, NOT NULL, DEFAULT 1 | 소속 게시판 번호 |
| title | VARCHAR(200) | NOT NULL | 게시글 제목 |
| content | TEXT | NOT NULL | 게시글 내용 |
| created_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 게시글 작성 일시 |
| updated_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP, ON UPDATE CURRENT_TIMESTAMP | 게시글 수정 일시 |

### 3-7. comments (댓글)

게시글에 등록된 댓글 정보를 저장하는 테이블이다.

| 컬럼명 | 자료형 | 제약 조건 | 설명 |
| --- | --- | --- | --- |
| id | INT | PK, NOT NULL, AUTO_INCREMENT | 댓글 고유 번호 |
| post_id | INT | FK, NOT NULL | 대상 게시글 번호 |
| user_id | INT | FK, NOT NULL | 댓글 작성자 번호 |
| content | TEXT | NOT NULL | 댓글 내용 |
| created_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 댓글 작성 일시 |

### 3-8. post_likes (게시글 추천)

사용자의 게시글 추천 정보를 저장하는 테이블이다.

| 컬럼명 | 자료형 | 제약 조건 | 설명 |
| --- | --- | --- | --- |
| post_id | INT | PK, FK, NOT NULL | 추천 대상 게시글 번호 |
| user_id | INT | PK, FK, NOT NULL | 추천한 사용자 번호 |
| created_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 추천 등록 일시 |

post_id와 user_id를 복합 기본 키로 구성한다.

### 3-9. post_reports (게시글 신고)

게시글에 대한 신고 내용과 관리자의 처리 상태를 저장하는 테이블이다.

| 컬럼명 | 자료형 | 제약 조건 | 설명 |
| --- | --- | --- | --- |
| id | INT | PK, NOT NULL, AUTO_INCREMENT | 신고 고유 번호 |
| post_id | INT | FK, DEFAULT NULL | 신고 대상 게시글 번호 |
| user_id | INT | FK, NOT NULL | 신고한 사용자 번호 |
| post_title | VARCHAR(200) | NOT NULL | 신고 대상 게시글 제목 |
| reason | VARCHAR(500) | NOT NULL | 신고 사유 |
| status | ENUM('pending', 'dismissed', 'resolved') | NOT NULL, DEFAULT 'pending' | 신고 처리 상태 |
| created_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 신고 접수 일시 |
| processed_at | TIMESTAMP | DEFAULT NULL | 신고 처리 일시 |

---

## 4. 테이블 관계

| 부모 테이블 | 자식 테이블 | 외래 키 | 관계 | 삭제 정책 |
| --- | --- | --- | --- | --- |
| users | runs | user_id | 1 : 0..1 | CASCADE |
| users | game_saves | user_id | 1 : 0..1 | CASCADE |
| users | posts | user_id | 1 : N | CASCADE |
| users | comments | user_id | 1 : N | CASCADE |
| users | post_likes | user_id | 1 : N | CASCADE |
| users | post_reports | user_id | 1 : N | CASCADE |
| boards | posts | board_id | 1 : N | RESTRICT |
| posts | comments | post_id | 1 : N | CASCADE |
| posts | post_likes | post_id | 1 : N | CASCADE |
| posts | post_reports | post_id | 0..1 : N | SET NULL |

runs_archive는 외래 키가 선언되지 않은 독립 테이블이다.

---

## 5. UNIQUE 제약 조건

| 테이블명 | 대상 컬럼 | 목적 |
| --- | --- | --- |
| users | username | 사용자 아이디 중복 방지 |
| runs | user_id | 사용자별 최고 기록 1개 유지 |
| boards | name | 게시판 이름 중복 방지 |
| post_reports | post_id, user_id | 동일 게시글에 대한 중복 신고 방지 |

post_likes는 post_id와 user_id의 복합 기본 키를 통해
동일 게시글에 대한 중복 추천을 방지한다.

---

## 6. 인덱스 구성

| 테이블명 | 인덱스명 | 대상 컬럼 |
| --- | --- | --- |
| runs | idx_runs_class_floor | class_name, highest_floor DESC |
| posts | idx_posts_board_created | board_id, created_at |
| comments | idx_comments_post_created | post_id, created_at |
| post_reports | idx_reports_status | status, created_at |

※ 기본 키, UNIQUE 키 및 단일 외래 키 인덱스는 생략한다.

---

## 7. ERD (Entity Relationship Diagram)

```mermaid
erDiagram

    users ||--o| runs : records
    users ||--o| game_saves : saves
    users ||--o{ posts : writes
    users ||--o{ comments : writes
    users ||--o{ post_likes : likes
    users ||--o{ post_reports : reports

    boards ||--o{ posts : contains

    posts ||--o{ comments : contains
    posts ||--o{ post_likes : receives
    posts |o--o{ post_reports : receives

    users {
        int id PK
        varchar username UK
        varchar password_hash
        timestamp created_at
        enum role
    }

    runs {
        int id PK
        int user_id FK,UK
        int highest_floor
        varchar class_name
        timestamp created_at
        longtext final_stats
        longtext special_items
        longtext passives
    }

    runs_archive {
        int id PK
        int user_id
        varchar username
        int highest_floor
        varchar class_name
        timestamp created_at
    }

    game_saves {
        int user_id PK,FK
        longtext save_data
        timestamp updated_at
    }

    boards {
        int id PK
        varchar name UK
        tinyint admin_only
        int sort_order
        timestamp created_at
    }

    posts {
        int id PK
        int user_id FK
        int board_id FK
        varchar title
        text content
        timestamp created_at
        timestamp updated_at
    }

    comments {
        int id PK
        int post_id FK
        int user_id FK
        text content
        timestamp created_at
    }

    post_likes {
        int post_id PK,FK
        int user_id PK,FK
        timestamp created_at
    }

    post_reports {
        int id PK
        int post_id FK
        int user_id FK
        varchar post_title
        varchar reason
        enum status
        timestamp created_at
        timestamp processed_at
    }
```

---

## 8. 데이터베이스 설계 특징

- 기본 키 및 외래 키를 통한 참조 무결성 유지
- UNIQUE 제약 조건을 통한 중복 데이터 방지
- 복합 기본 키를 활용한 게시글 추천 관리
- 사용자별 최고 도전 기록 및 게임 저장 데이터 관리
- JSON 형식의 게임 상태 및 최종 빌드 정보 저장
- JSON_VALID 제약 조건을 통한 JSON 데이터 검증
- ENUM 자료형을 활용한 사용자 권한 및 신고 상태 관리
- CASCADE를 활용한 종속 데이터 삭제
- SET NULL을 활용한 게시글 삭제 후 신고 기록 보존
- 복합 인덱스를 활용한 순위 및 게시글 조회 최적화
- 독립 테이블을 활용한 과거 도전 기록 보관
