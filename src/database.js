/**
 * 계정, 로그인 세션과 친구 요청을 저장한다. DATABASE_URL이 있으면 PostgreSQL을 쓰고,
 * 없으면 기존 SQLite 파일을 연다. SQL 값은 항상 별도 매개변수로 넘긴다.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';

const schema = [
  `CREATE TABLE IF NOT EXISTS accounts (
    name TEXT PRIMARY KEY, salt TEXT NOT NULL, password TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY, name TEXT NOT NULL REFERENCES accounts(name), expires BIGINT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS friends (
    sender TEXT NOT NULL REFERENCES accounts(name), receiver TEXT NOT NULL REFERENCES accounts(name),
    accepted INTEGER NOT NULL DEFAULT 0 CHECK (accepted IN (0, 1)), PRIMARY KEY (sender, receiver)
  )`,
  'CREATE INDEX IF NOT EXISTS sessions_expires_idx ON sessions (expires)',
  'CREATE INDEX IF NOT EXISTS friends_receiver_idx ON friends (receiver)',
];

const account = 'SELECT name, salt, password FROM accounts WHERE name = ?';
const acceptFriend = 'UPDATE friends SET accepted = 1 WHERE sender = ? AND receiver = ?';
const addFriend = 'INSERT INTO friends (sender, receiver) VALUES (?, ?) ON CONFLICT (sender, receiver) DO NOTHING';

/**
 * PostgreSQL 연결에 쿼리를 보낸다. 코드에 고정된 SQL의 ?를 드라이버가 쓰는 $번호로 바꾼다.
 * @param {import('pg').Pool|import('pg').PoolClient} connection 풀 또는 트랜잭션에 빌린 연결.
 * @param {string} sql ? 자리표시자가 있는 SQL.
 * @param {Array<string|number>} values 자리표시자에 넣을 값.
 * @returns {Promise<import('pg').QueryResult>} 조회 결과 또는 변경 행 수.
 */
function pgQuery(connection, sql, values) {
  let placeholder = 0;
  return connection.query(sql.replace(/\?/g, () => '$' + ++placeholder), values);
}

/**
 * PostgreSQL 연결 하나에서 여러 SQL을 함께 반영한다. 실패하면 이전 상태로 되돌린다.
 * @param {import('pg').Pool} pool PostgreSQL 연결 풀.
 * @param {function(import('pg').PoolClient):Promise<*>} work 트랜잭션에서 실행할 작업.
 * @returns {Promise<*>} 작업이 반환한 값.
 */
async function transaction(pool, work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

/**
 * 런타임 환경에 맞는 저장소를 열고 테이블을 준비한다. 접속 오류는 서버 시작 실패로 처리한다.
 * @param {{url?:string, directory:string}} options PostgreSQL 주소와 로컬 SQLite 디렉터리.
 * @returns {Promise<object>} 계정 API에서 쓰는 동일한 메서드를 제공하는 DB 객체.
 */
export async function openDatabase({ url, directory }) {
  let run;
  let all;
  let close;
  let requestFriend;
  if (url) {
    const pool = new pg.Pool({ connectionString: url, max: 5, connectionTimeoutMillis: 5000 });
    pool.on('error', error => console.error('PostgreSQL connection:', error.code || error.name));
    run = async (sql, ...values) => (await pgQuery(pool, sql, values)).rowCount;
    all = async (sql, ...values) => (await pgQuery(pool, sql, values)).rows;
    close = () => pool.end();

    /**
     * 친구 요청 둘이 동시에 들어와도 같은 두 계정 행을 순서대로 잠가 한 번씩 처리한다.
     * @param {string} sender 로그인한 계정.
     * @param {string} receiver 친구 요청 대상.
     * @returns {Promise<boolean>} 대상이 존재하면 true.
     */
    requestFriend = (sender, receiver) => transaction(pool, async client => {
      const pair = await pgQuery(client,
        'SELECT name FROM accounts WHERE name IN (?, ?) ORDER BY name FOR UPDATE', [sender, receiver]);
      if (pair.rowCount !== 2) return false;
      const reverse = await pgQuery(client, acceptFriend, [receiver, sender]);
      if (!reverse.rowCount) await pgQuery(client, addFriend, [sender, receiver]);
      return true;
    });
  } else {
    mkdirSync(directory, { recursive: true });
    const sqlite = new DatabaseSync(join(directory, 'game.sqlite'));
    run = (sql, ...values) => sqlite.prepare(sql).run(...values).changes;
    all = (sql, ...values) => sqlite.prepare(sql).all(...values);
    close = () => sqlite.close();

    /**
     * 기존 SQLite 파일에서 요청을 보내거나 받은 요청을 수락한다.
     * 동기 드라이버에서 조회와 쓰기를 연달아 실행하므로 다른 방 요청이 사이에 끼어들지 않는다.
     * @param {string} sender 로그인한 계정.
     * @param {string} receiver 친구 요청 대상.
     * @returns {boolean} 대상이 존재하면 true.
     */
    requestFriend = (sender, receiver) => {
      if (sender === receiver || !sqlite.prepare(account).get(receiver)) return false;
      if (!run(acceptFriend, receiver, sender)) run(addFriend, sender, receiver);
      return true;
    };
  }

  try {
    for (const statement of schema) await run(statement);
  } catch (error) {
    await close();
    throw error;
  }

  return {
    /**
     * DB가 요청에 응답하는지 확인한다.
     * @returns {Promise<void>} 연결 오류가 있으면 실패한다.
     */
    async ping() { await all('SELECT 1'); },

    /**
     * 닉네임이 비어 있으면 가입 정보를 저장한다.
     * @param {string} name 닉네임.
     * @param {string} salt 비밀번호 해시에 사용한 임의 문자열.
     * @param {string} password 해시의 16진수 표현.
     * @returns {Promise<number>|number} 추가한 행 수. 이미 가입한 닉네임이면 0.
     */
    createAccount(name, salt, password) {
      return run('INSERT INTO accounts (name, salt, password) VALUES (?, ?, ?) ON CONFLICT (name) DO NOTHING', name, salt, password);
    },

    /**
     * 로그인에 필요한 계정 정보를 찾는다.
     * @param {string} name 닉네임.
     * @returns {Promise<object|undefined>} 비밀번호 해시와 salt가 있는 계정 행.
     */
    async getAccount(name) { return (await all(account, name))[0]; },

    /**
     * 만료되지 않은 세션이 가리키는 계정을 찾는다.
     * @param {string} token 브라우저가 보낸 세션 토큰.
     * @param {number} now 현재 밀리초 시각.
     * @returns {Promise<string|undefined>} 로그인한 닉네임.
     */
    async getSession(token, now) {
      return (await all('SELECT name FROM sessions WHERE token = ? AND expires > ?', token, now))[0]?.name;
    },

    /**
     * 새 세션을 저장한 뒤 이 브라우저의 이전 토큰과 만료 토큰을 정리한다.
     * @param {string} previous 요청에 담긴 이전 세션 토큰.
     * @param {string} token 새 세션 토큰.
     * @param {string} name 로그인한 닉네임.
     * @param {number} now 세션을 만든 밀리초 시각.
     * @param {number} expires 세션 만료 밀리초 시각.
     * @returns {Promise<void>} 세션 저장이 끝나면 반환한다.
     */
    async createSession(previous, token, name, now, expires) {
      await run('INSERT INTO sessions (token, name, expires) VALUES (?, ?, ?)', token, name, expires);
      await run('DELETE FROM sessions WHERE token = ? OR expires <= ?', previous, now);
    },

    /**
     * 로그아웃할 세션을 삭제한다.
     * @param {string} token 만료시킬 토큰.
     * @returns {Promise<number>|number} 삭제한 행 수.
     */
    deleteSession(token) { return run('DELETE FROM sessions WHERE token = ?', token); },

    /**
     * 보낸 요청과 받은 요청, 수락된 친구를 함께 조회한다.
     * @param {string} name 로그인한 닉네임.
     * @returns {Promise<object[]>|object[]} sender, receiver, accepted가 있는 행.
     */
    listFriends(name) {
      return all('SELECT sender, receiver, accepted FROM friends WHERE sender = ? OR receiver = ?', name, name);
    },
    requestFriend,
    close,
  };
}
