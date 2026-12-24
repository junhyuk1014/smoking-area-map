const express = require('express');
const path = require('path');
const fs = require('fs');
const sqlite3 = require('sqlite3').verbose();
const rateLimit = require('express-rate-limit'); // [수정] 1. 라이브러리 불러오기
const app = express();
const PORT = 3000;

// --- 0. SQLite 데이터베이스 연결 ---
const dbPath = path.join(__dirname, 'zones.db');
const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('데이터베이스 연결 실패:', err.message);
  } else {
    console.log('SQLite 데이터베이스(zones.db)에 연결되었습니다.');
  }
});

// 0-1. 서버 시작 시 enforcement_zones 테이블 생성
db.serialize(() => {
  db.run(`
    CREATE TABLE IF NOT EXISTS enforcement_zones (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT,
      latitude REAL,
      longitude REAL,
      address TEXT
    )
  `, (err) => {
    if (err) {
      console.error('테이블 생성 실패:', err.message);
    } else {
      console.log('... "enforcement_zones" 테이블이 준비되었습니다.');
    }
  });
});


// --- 1. 미들웨어 설정 ---
app.use(express.json());

// Kakao Maps JavaScript SDK: configure the key through the environment.
app.get('/kakao-sdk.js', (req, res) => {
  const key = process.env.KAKAO_MAPS_JS_KEY;
  if (!key) {
    return res.status(503).type('text/plain').send('Set KAKAO_MAPS_JS_KEY before starting the server.');
  }
  res.redirect('https://dapi.kakao.com/v2/maps/sdk.js?appkey='
    + encodeURIComponent(key) + '&libraries=drawing,services');
});

app.use(express.static(path.join(__dirname, 'public'))); // 'public' 폴더를 static으로 제공

// [수정] 2. 요청 횟수 제한(Rate Limiter) 미들웨어 설정
const apiLimiter = rateLimit({
	windowMs: 24 * 60 * 60 * 1000, // 기준 시간 (24시간)
	max: 3, // 허용 횟수 (3번)
	message: {
        message: '하루에 3번까지만 단속구역을 생성하거나 삭제할 수 있습니다.'
    },
	standardHeaders: true, // 표준 헤더 사용
	legacyHeaders: false, // X-RateLimit-* 헤더 비활성화
});


// --- 2. JSON 파일에서 *정적* 데이터 불러오기 ---
const rawSmokingData = require('./merged_SmokingAreas.json');
const rawNonSmokingData = require('./merged_nonSmokingAreas.json');

// --- 3. 흡연구역 데이터 변환 ---
const transformedSmokingZones = rawSmokingData.map(item => {
  return {
    _id: item.id,
    name: item.area_nm,
    type: "designated_area",
    location: {
      type: "Point",
      coordinates: [item.longitude, item.latitude]
    },
    address: item.rdnmadr || item.lnmadr,
    description: item.area_desc,
    imageUrl: item.fclty_knd
  };
});

// --- 4. 금연구역 데이터 변환 ---
const transformedNonSmokingAreas = rawNonSmokingData.map(item => {
  const area = parseFloat(item.area_ar) || 0;
  const radius = Math.sqrt(area / Math.PI);

  return {
    _id: item.id,
    name: item.area_nm,
    type: "no_smoking_zone",
    location: {
      type: "Point",
      coordinates: [item.longitude, item.latitude]
    },
    radius: radius,
    address: item.rdnmadr || item.lnmadr,
    description: item.area_desc,
    area_sqm: area,
    legal_basis: item.area_basis,
    fine: item.ffnlg,
    imageUrl: item.fclty_knd
  };
});


// --- 6. 정적 데이터를 mockData에 적용 ---
const mockData = {
  smokingZones: transformedSmokingZones,
  noSmokingAreas: transformedNonSmokingAreas
};

// --- 클라이언트 형식에 맞게 DB row를 변환하는 헬퍼 함수 ---
const transformDbRowToZone = (row) => {
  return {
    _id: row.id,
    name: row.name,
    type: row.type,
    location: {
      type: "Point",
      coordinates: [row.longitude, row.latitude] // [lon, lat] 순서
    },
    address: row.address
  };
};

// --- 7. API 엔드포인트 (GET) ---

// 7-1. 모든 구역 정보 (지도 초기 로딩용)
app.get('/zones', (req, res) => {
  db.all('SELECT * FROM enforcement_zones', [], (err, rows) => {
    if (err) {
      res.status(500).json({ message: '단속구역 조회 실패', error: err.message });
      return;
    }
    
    const enforcementZones = rows.map(transformDbRowToZone);
    
    res.json({
      smokingZones: mockData.smokingZones,
      noSmokingAreas: mockData.noSmokingAreas,
      enforcementZones: enforcementZones
    });
  });
});

// 7-2. 흡연구역 리소스 (정적)
app.get('/smoking-zones', (req, res) => {
  res.json(mockData.smokingZones);
});

// 7-3. 금연구역 리소스 (정적)
app.get('/nonsmoking-zones', (req, res) => {
  res.json(mockData.noSmokingAreas);
});

// 7-4. 단속구역 리소스 (GET)
app.get('/enforcement-zones', (req, res) => {
  db.all('SELECT * FROM enforcement_zones', [], (err, rows) => {
    if (err) {
      res.status(500).json({ message: '단속구역 조회 실패', error: err.message });
      return;
    }
    const enforcementZones = rows.map(transformDbRowToZone);
    res.json(enforcementZones);
  });
});


// --- 8. API 엔드포인트 (POST) - 새 단속구역 추가 ---
// [수정] 3. apiLimiter 적용
app.post('/enforcement-zones', apiLimiter, (req, res) => {
  try {
    const { name, latitude, longitude, address } = req.body;

    if (!name || !latitude || !longitude) {
      return res.status(400).json({ message: '이름, 위도, 경도가 모두 필요합니다.' });
    }

    const newZoneData = {
      id: `ez${Date.now()}`,
      name: name,
      type: 'hotspot', 
      latitude: latitude,
      longitude: longitude,
      address: address || ''
    };

    const sql = `INSERT INTO enforcement_zones (id, name, type, latitude, longitude, address)
                 VALUES (?, ?, ?, ?, ?, ?)`;
    const params = [
      newZoneData.id, 
      newZoneData.name, 
      newZoneData.type, 
      newZoneData.latitude, 
      newZoneData.longitude, 
      newZoneData.address
    ];

    db.run(sql, params, function(err) {
      if (err) {
        console.error('단속구역 추가 실패 (DB):', err.message);
        return res.status(500).json({ message: '서버 오류로 DB 저장에 실패했습니다.' });
      }

      const transformedNewZone = transformDbRowToZone(newZoneData);

      console.log('새 단속구역 추가 완료:', newZoneData.name);
      res.status(201).json(transformedNewZone);
    });

  } catch (error) {
    console.error('단속구역 추가 중 예외 발생:', error);
    res.status(500).json({ message: '서버 오류가 발생했습니다.' });
  }
});

// --- 9. API 엔드포인트 (DELETE) - 단속구역 삭제 ---
// [수정] 4. apiLimiter 적용
app.delete('/enforcement-zones/:zoneId', apiLimiter, (req, res) => {
  try {
    const { zoneId } = req.params;

    if (!zoneId) {
      return res.status(400).json({ message: '구역 ID가 필요합니다.' });
    }

    const sql = 'DELETE FROM enforcement_zones WHERE id = ?';
    
    db.run(sql, [zoneId], function(err) {
      if (err) {
        console.error('단속구역 삭제 실패 (DB):', err.message);
        return res.status(500).json({ message: '서버 오류로 DB 삭제에 실패했습니다.' });
      }

      if (this.changes === 0) {
        return res.status(404).json({ message: '해당 구역을 찾을 수 없습니다.' });
      }

      console.log('단속구역 삭제 완료 (ID):', zoneId);
      res.status(200).json({ message: '구역이 성공적으로 삭제되었습니다.' });
    });

  } catch (error) {
    console.error('단속구역 삭제 중 예외 발생:', error);
    res.status(500).json({ message: '서버 오류가 발생했습니다.' });
  }
});


// --- 10. 기본 라우트 및 서버 시작 ---
// (주의: index.html이 'public' 폴더 안에 있어야 함)
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`서버가 http://localhost:${PORT} 에서 실행 중입니다.`);
  console.log(`... 총 ${transformedSmokingZones.length}개의 흡연구역(JSON) 데이터를 로드했습니다.`);
  console.log(`... 총 ${transformedNonSmokingAreas.length}개의 금연구역(JSON) 데이터를 로드했습니다.`);
  db.get('SELECT COUNT(*) as count FROM enforcement_zones', (err, row) => {
    if (row) {
      console.log(`... 총 ${row.count}개의 단속구역(DB) 데이터를 로드했습니다.`);
    }
  });
});