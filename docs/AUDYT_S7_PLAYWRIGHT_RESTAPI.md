# Audyt S7 - Testy REST API (Playwright + TypeScript)

## 1. Środowisko i identyfikacja wersji
* **Aplikacja:** Komis samochodowy (`komis-starter`)
* **Branch:** `s7-playwright`
* **Bazowy commit (SHA kodu aplikacji):** `7a2294e7243a0e158dc685533071191305c25aed`
* **Środowisko:** Node.js `v24.21.0`, `@playwright/test` `^1.65.2`, `typescript` `^5.9.3`
* **Lokalnie (`BASE_URL`):** `http://localhost:3000`
* **Chmura (`BASE_URL`):** `https://atins-7812-1-484ku1e17-nauka5.vercel.app` (Weryfikacja wyłącznie bezpiecznymi żądaniami odczytu `GET`)


## 2. Kontrakt REST API Komisu
Testy automatyczne weryfikują endpointy w `src/server.js`

| Endpoint            | Metoda | Oczekiwany status | Content-Type       | Kształt odpowiedzi JSON / kontrakt                                                                                                                                                                     | Tryb               |
| :------------------ | :----- | :---------------- | :----------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------- |
| `/health`           | `GET`  | `200`             | `application/json` | `{ "status": "ok" }`                                                                                                                                                                                   | Lokalny / Chmurowy |
| `/api/cars`         | `GET`  | `200`             | `application/json` | `{ "count": number, "data": Array<CarItem> }` (`count === data.length` gdy `image_object_key === null` wtedy `image_url === null` w przeciwnym razie `https://...` lub `null` przy braku obiektu w S3) | Lokalny / Chmurowy |
| `/api/db-check`     | `GET`  | `200`             | `application/json` | `{ "connected": true, "database": string, "user": string, "now": string }`                                                                                                                             | Lokalny / Chmurowy |
| `/api/nie-istnieje` | `GET`  | `404`             | `application/json` | `{ "error": "Nie znaleziono zasobu." }`                                                                                                                                                                | Lokalny / Chmurowy |
| `/api/cars`         | `POST` | `405`             | `application/json` | `{ "error": "Użyj GET /api/cars." }`                                                                                                                                                                   | Tylko lokalny      |

## 3. Uruchomienie i wyniki testów (PASS)

### 3.1. Lokalnie (`http://localhost:3000`)
**Wykoanno w CMD:**
```cmd
set BASE_URL=http://localhost:3000
npx playwright test
```

**Wynik:**
```text
Running 5 tests using 1 worker

  ok 1 e2e\health.spec.ts:3:1 › Komis: backend jest dostępny (35ms)
  ok 2 e2e\komis-api.spec.ts:20:3 › Kontrakt REST API Komisu › GET /api/cars zwraca listę samochodów zgodną z kontraktem (1.1s)
  ok 3 e2e\komis-api.spec.ts:48:3 › Kontrakt REST API Komisu › GET /api/db-check potwierdza połączenie z bazą Neon (77ms)
  ok 4 e2e\komis-api.spec.ts:59:3 › Kontrakt REST API Komisu › GET /api/nie-istnieje zwraca 404 i komunikat JSON (12ms)
  ok 5 e2e\komis-api.spec.ts:69:3 › Kontrakt REST API Komisu › POST /api/cars zwraca 405 Method Not Allowed (31ms)

  5 passed (1.8s)
```

### 3.2. Środowisko chmurowe Vercel Preview
**Wykonano w CMD**:
```cmd
set BASE_URL=https://atins-7812-1-484ku1e17-nauka5.vercel.app
npx playwright test -g "GET|Komis: backend"
```

**Wynik:**
```text
Running 4 tests using 1 worker

  ok 1 e2e\health.spec.ts:3:1 › Komis: backend jest dostępny (535ms)
  ok 2 e2e\komis-api.spec.ts:20:3 › Kontrakt REST API Komisu › GET /api/cars zwraca listę samochodów zgodną z kontraktem (2.3s)
  ok 3 e2e\komis-api.spec.ts:48:3 › Kontrakt REST API Komisu › GET /api/db-check potwierdza połączenie z bazą Neon (442ms)
  ok 4 e2e\komis-api.spec.ts:59:3 › Kontrakt REST API Komisu › GET /api/nie-istnieje zwraca 404 i komunikat JSON (355ms)

  4 passed (4.2s)
```

Oba środowiska zachowują pełną spójność kontraktu HTTP, różnica dotyczy wyłącznie czasu odpowiedzi (np. `GET /health`: `35ms` lokalnie vs `535ms` w chmurze ze względu na narzut sieciowy TLS/HTTPS oraz cold start funkcji serverless na Vercelu)


## 4. Kontrolowany eksperyment `PASS -> FAIL -> PASS`

1. **Stan początkowy (`PASS`):** Test `e2e/health.spec.ts` oczekiwał statusu `200` i zakończył się wynikiem `1 passed`.
2. **Kontrolowana porażka (`FAIL`):** W pliku `e2e/health.spec.ts` zmieniłem tymczasowo   `expect(response.status()).toBe(200)` na `toBe(201)` bez modyfikacji kodu serwera (`src/server.js`), a następnie uruchomiłem `npx playwright test e2e/health.spec.ts`.

**Wynik:**
```text
  1) e2e\health.spec.ts:3:1 › Komis: backend jest dostępny

    Error: expect(received).toBe(expected) // Object.is equality

    Expected: 201
    Received: 200

      4 |   const response = await request.get('/health');
      5 |
    > 6 |   expect(response.status()).toBe(201);
        |                             ^
```

3. **Przywrócenie (`PASS`):** Po przywróceniu oczekiwanej wartości `200` ponowne uruchomienie `npx playwright test` zakończyło się wynikiem `5 passed`.
4. **Wnioski z eksperymentu:** Test poprawnie wykrył niezgodność między oczekiwanym kontraktem (`Expected: 201`) a odpowiedzią serwera (`Received: 200`), precyzyjnie wskazując plik i numer linii asercjii. Potwierdza to, że zdany test nie jest wynikiem testu, gdzie zawsze jego wartość wyniesie true.

## 5. Ograniczenia testów i inne

  * Testy weryfikują kontrakt warstwy HTTP (czyli status, nagłówek `Content-Type`, typy i strukturę JSON) ale nie sprawdzają warstwy interfejsu użytkownika (UI) w przeglądarce ani wydajności pod obciążeniem.
  * Test `GET /api/cars` weryfikuje spójność pól dla obecnych rekordów w bazie danych, ale nie tworzy izolowanych danych testowych (brak operacji zapisu `POST`/`PUT`/`DELETE` na bazie w tym etapie).
  * Podpisane adresy URL z Object Storage (`image_url`) sprawdzane są pod kątem prefiksu `https://` lub wartości `null` (brak pobierania samego pliku binarnego obrazu w teście).
* **AI wykorzystane** jako asystent wspierający przygotowanie kodu do testów (folder e2e). Wszystkie testy zostały samodzielnie uruchomione i zweryfikowane lokalnie oraz w środowisku Vercel.