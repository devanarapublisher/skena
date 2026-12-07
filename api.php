<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

// Konfigurasi koneksi MySQL / MariaDB (phpMyAdmin)
$dbHost = '127.0.0.1';
$dbName = 'db_studi_khs';
$dbUser = 'root';
$dbPass = '';
$dbCharset = 'utf8mb4';

const ALLOWED_GRADES = ['A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'D', 'E'];

function respondJson(int $status, array $payload): void
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}

function normalizeAccessCode(?string $raw): string
{
    $clean = strtoupper(trim((string) $raw));
    $clean = preg_replace('/[^A-Z0-9\-]/', '', $clean);
    return substr((string) $clean, 0, 32);
}

function generateAccessCode(): string
{
    $chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    $part = '';
    for ($i = 0; $i < 6; $i++) {
        $part .= $chars[random_int(0, strlen($chars) - 1)];
    }
    return 'SK-' . $part;
}

function normalizeGrade(?string $raw): string
{
    $grade = strtoupper(trim((string) $raw));
    return in_array($grade, ALLOWED_GRADES, true) ? $grade : 'B';
}

try {
    $dsn = "mysql:host={$dbHost};dbname={$dbName};charset={$dbCharset}";
    $pdo = new PDO($dsn, $dbUser, $dbPass, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
} catch (PDOException $e) {
    respondJson(500, [
        'ok' => false,
        'error' => 'Koneksi ke database db_studi_khs gagal.',
    ]);
}

$rawBody = file_get_contents('php://input');
$body = json_decode($rawBody ?: '[]', true);
if (!is_array($body)) {
    $body = [];
}

$action = trim((string) ($_GET['action'] ?? ($body['action'] ?? '')));
$accessCode = normalizeAccessCode($_GET['code'] ?? ($body['code'] ?? ''));

function findStudentByCode(PDO $pdo, string $code): ?array
{
    if ($code === '') {
        return null;
    }
    $stmt = $pdo->prepare('SELECT * FROM students WHERE access_code = ? LIMIT 1');
    $stmt->execute([$code]);
    $student = $stmt->fetch();
    return $student ?: null;
}

function getOrCreateStudent(PDO $pdo, string $code, bool $createIfMissing = true): ?array
{
    if ($code !== '') {
        $existing = findStudentByCode($pdo, $code);
        if ($existing) {
            return $existing;
        }
        if (!$createIfMissing) {
            return null;
        }
        $insert = $pdo->prepare('INSERT INTO students (access_code) VALUES (?)');
        $insert->execute([$code]);
        return findStudentByCode($pdo, $code);
    }

    if (!$createIfMissing) {
        return null;
    }

    for ($attempt = 0; $attempt < 6; $attempt++) {
        $newCode = generateAccessCode();
        if (!findStudentByCode($pdo, $newCode)) {
            $insert = $pdo->prepare('INSERT INTO students (access_code) VALUES (?)');
            $insert->execute([$newCode]);
            return findStudentByCode($pdo, $newCode);
        }
    }

    return null;
}

function touchLastSeen(PDO $pdo, int $studentId): void
{
    $stmt = $pdo->prepare('UPDATE students SET last_seen_at = CURRENT_TIMESTAMP WHERE id = ?');
    $stmt->execute([$studentId]);
}

function loadFullWorkspace(PDO $pdo, array $student): array
{
    $studentId = (int) $student['id'];

    $cStmt = $pdo->prepare(
        'SELECT id, semester, code, name, sks, grade
         FROM courses
         WHERE student_id = ?
         ORDER BY semester ASC, id ASC'
    );
    $cStmt->execute([$studentId]);
    $courses = array_map(static function (array $row): array {
        return [
            'id' => (int) $row['id'],
            'semester' => (int) $row['semester'],
            'code' => (string) $row['code'],
            'name' => (string) $row['name'],
            'sks' => (int) $row['sks'],
            'grade' => (string) $row['grade'],
        ];
    }, $cStmt->fetchAll());

    $rStmt = $pdo->prepare(
        'SELECT semester, note
         FROM reflections
         WHERE student_id = ?
         ORDER BY semester ASC'
    );
    $rStmt->execute([$studentId]);
    $reflections = [];
    foreach ($rStmt->fetchAll() as $rRow) {
        $reflections[(string) (int) $rRow['semester']] = (string) $rRow['note'];
    }

    return [
        'ok' => true,
        'student' => [
            'access_code' => (string) $student['access_code'],
            'student_name' => (string) $student['student_name'],
            'nim_or_note' => (string) ($student['nim_or_note'] ?? ''),
            'target_sks' => (int) $student['target_sks'],
            'plan_tier' => (string) $student['plan_tier'],
            'plan_label' => (string) $student['plan_label'],
            'is_active' => (int) $student['is_active'] === 1,
        ],
        'courses' => $courses,
        'reflections' => $reflections,
    ];
}

function ensureActiveStudent(PDO $pdo, string $code, bool $createIfMissing = true): array
{
    $student = getOrCreateStudent($pdo, $code, $createIfMissing);
    if (!$student) {
        respondJson(404, [
            'ok' => false,
            'error' => 'Akun atau kode akses tidak ditemukan.',
        ]);
    }
    if ((int) $student['is_active'] !== 1) {
        respondJson(403, [
            'ok' => false,
            'error' => 'Akses untuk kode ini sedang dinonaktifkan.',
        ]);
    }
    touchLastSeen($pdo, (int) $student['id']);
    return $student;
}

try {
    switch ($action) {
        case 'bootstrap': {
            $student = ensureActiveStudent($pdo, $accessCode, true);
            respondJson(200, loadFullWorkspace($pdo, $student));
        }

        case 'switch_code': {
            if ($accessCode === '') {
                respondJson(400, [
                    'ok' => false,
                    'error' => 'Masukkan kode akses yang valid.',
                ]);
            }
            $student = ensureActiveStudent($pdo, $accessCode, false);
            respondJson(200, loadFullWorkspace($pdo, $student));
        }

        case 'save_profile': {
            $student = ensureActiveStudent($pdo, $accessCode, true);
            $studentId = (int) $student['id'];

            $name = trim((string) ($body['student_name'] ?? $student['student_name']));
            if ($name === '') {
                $name = 'Mahasiswa';
            }
            $name = mb_substr($name, 0, 100);

            $nimOrNote = mb_substr(
                trim((string) ($body['nim_or_note'] ?? ($student['nim_or_note'] ?? ''))),
                0,
                60
            );

            $targetSks = (int) ($body['target_sks'] ?? $student['target_sks']);
            if ($targetSks < 40) {
                $targetSks = 40;
            } elseif ($targetSks > 240) {
                $targetSks = 240;
            }

            $stmt = $pdo->prepare(
                'UPDATE students
                 SET student_name = ?, nim_or_note = ?, target_sks = ?
                 WHERE id = ?'
            );
            $stmt->execute([$name, $nimOrNote, $targetSks, $studentId]);

            $updated = findStudentByCode($pdo, (string) $student['access_code']) ?: $student;
            respondJson(200, loadFullWorkspace($pdo, $updated));
        }

        case 'save_course': {
            $student = ensureActiveStudent($pdo, $accessCode, true);
            $studentId = (int) $student['id'];

            $courseId = isset($body['id']) && $body['id'] !== '' ? (int) $body['id'] : 0;
            $semester = max(1, min(14, (int) ($body['semester'] ?? 1)));
            $code = mb_substr(strtoupper(trim((string) ($body['code'] ?? ''))), 0, 30);
            $name = mb_substr(trim((string) ($body['name'] ?? '')), 0, 160);
            $sks = max(1, min(24, (int) ($body['sks'] ?? 3)));
            $grade = normalizeGrade($body['grade'] ?? 'B');

            if ($name === '') {
                respondJson(400, [
                    'ok' => false,
                    'error' => 'Nama mata kuliah wajib diisi.',
                ]);
            }

            if ($courseId > 0) {
                $upd = $pdo->prepare(
                    'UPDATE courses
                     SET semester = ?, code = ?, name = ?, sks = ?, grade = ?
                     WHERE id = ? AND student_id = ?'
                );
                $upd->execute([$semester, $code, $name, $sks, $grade, $courseId, $studentId]);
            } else {
                $ins = $pdo->prepare(
                    'INSERT INTO courses (student_id, semester, code, name, sks, grade)
                     VALUES (?, ?, ?, ?, ?, ?)'
                );
                $ins->execute([$studentId, $semester, $code, $name, $sks, $grade]);
            }

            respondJson(200, loadFullWorkspace($pdo, $student));
        }

        case 'bulk_add_courses': {
            $student = ensureActiveStudent($pdo, $accessCode, true);
            $studentId = (int) $student['id'];
            $items = $body['courses'] ?? [];

            if (!is_array($items) || count($items) === 0) {
                respondJson(400, [
                    'ok' => false,
                    'error' => 'Tidak ada mata kuliah untuk ditambahkan.',
                ]);
            }

            $pdo->beginTransaction();
            $ins = $pdo->prepare(
                'INSERT INTO courses (student_id, semester, code, name, sks, grade)
                 VALUES (?, ?, ?, ?, ?, ?)'
            );

            $insertedCount = 0;
            foreach ($items as $item) {
                if (!is_array($item)) {
                    continue;
                }
                $name = mb_substr(trim((string) ($item['name'] ?? '')), 0, 160);
                if ($name === '') {
                    continue;
                }
                $semester = max(1, min(14, (int) ($item['semester'] ?? 1)));
                $code = mb_substr(strtoupper(trim((string) ($item['code'] ?? ''))), 0, 30);
                $sks = max(1, min(24, (int) ($item['sks'] ?? 3)));
                $grade = normalizeGrade($item['grade'] ?? 'B');

                $ins->execute([$studentId, $semester, $code, $name, $sks, $grade]);
                $insertedCount++;
            }
            $pdo->commit();

            $res = loadFullWorkspace($pdo, $student);
            $res['inserted_count'] = $insertedCount;
            respondJson(200, $res);
        }

        case 'apply_retakes': {
            $student = ensureActiveStudent($pdo, $accessCode, true);
            $studentId = (int) $student['id'];
            $updates = $body['updates'] ?? [];

            if (!is_array($updates) || count($updates) === 0) {
                respondJson(400, [
                    'ok' => false,
                    'error' => 'Pilih minimal satu mata kuliah untuk diterapkan.',
                ]);
            }

            $pdo->beginTransaction();
            $upd = $pdo->prepare(
                'UPDATE courses
                 SET grade = ?
                 WHERE id = ? AND student_id = ?'
            );

            foreach ($updates as $u) {
                if (!is_array($u)) {
                    continue;
                }
                $cid = (int) ($u['id'] ?? 0);
                $newGrade = normalizeGrade($u['grade'] ?? 'B');
                if ($cid > 0) {
                    $upd->execute([$newGrade, $cid, $studentId]);
                }
            }
            $pdo->commit();

            respondJson(200, loadFullWorkspace($pdo, $student));
        }

        case 'delete_course': {
            $student = ensureActiveStudent($pdo, $accessCode, true);
            $courseId = (int) ($body['id'] ?? 0);

            if ($courseId > 0) {
                $del = $pdo->prepare('DELETE FROM courses WHERE id = ? AND student_id = ?');
                $del->execute([$courseId, (int) $student['id']]);
            }

            respondJson(200, loadFullWorkspace($pdo, $student));
        }

        case 'clear_courses': {
            $student = ensureActiveStudent($pdo, $accessCode, true);
            $del = $pdo->prepare('DELETE FROM courses WHERE student_id = ?');
            $del->execute([(int) $student['id']]);

            respondJson(200, loadFullWorkspace($pdo, $student));
        }

        case 'save_reflection': {
            $student = ensureActiveStudent($pdo, $accessCode, true);
            $studentId = (int) $student['id'];
            $semester = max(1, min(14, (int) ($body['semester'] ?? 1)));
            $note = trim((string) ($body['note'] ?? ''));

            $upsert = $pdo->prepare(
                'INSERT INTO reflections (student_id, semester, note)
                 VALUES (?, ?, ?)
                 ON DUPLICATE KEY UPDATE note = VALUES(note)'
            );
            $upsert->execute([$studentId, $semester, $note]);

            respondJson(200, loadFullWorkspace($pdo, $student));
        }

        case 'set_plan': {
            $student = ensureActiveStudent($pdo, $accessCode, true);
            $studentId = (int) $student['id'];
            $tier = (($body['plan_tier'] ?? 'trial') === 'pro') ? 'pro' : 'trial';
            $label = mb_substr(
                trim((string) ($body['plan_label'] ?? ($tier === 'pro' ? 'Pro Aktif' : 'Gratis / Uji Coba'))),
                0,
                80
            );

            $upd = $pdo->prepare(
                'UPDATE students
                 SET plan_tier = ?, plan_label = ?
                 WHERE id = ?'
            );
            $upd->execute([$tier, $label, $studentId]);

            $updated = findStudentByCode($pdo, (string) $student['access_code']) ?: $student;
            respondJson(200, loadFullWorkspace($pdo, $updated));
        }

        default:
            respondJson(400, [
                'ok' => false,
                'error' => 'Aksi API tidak dikenali.',
            ]);
    }
} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    respondJson(500, [
        'ok' => false,
        'error' => 'Terjadi kesalahan pada proses database.',
    ]);
}