# ClinicFlow — Student Presentation & Troubleshooting Guide

Use this cheat sheet during your presentation if your professor modifies or removes code and asks you to find and fix the bug.

---

## 1. Where to Look First (30-Second Triage)

When something breaks, check these **3 places in order**:

1. **Red squiggly lines / Compiler error?**
   - **Frontend (Vite terminal or browser screen):** Shows the exact file and line number (e.g., `SyntaxError`, missing `import`, typo in variable name, missing `}`).
   - **Backend (Spring Boot terminal):** Shows the exact `.java` file and line number (e.g., missing `;`, missing `@Service`, wrong method name, bean injection failure).
2. **Browser DevTools (`F12`) → Console & Network tabs:**
   - **Console tab:** Shows JavaScript runtime errors (`TypeError: Cannot read properties of undefined`, `is not a function`, etc.) with the exact `.jsx` / `.js` line number.
   - **Network tab (click the red request):**
     - **Status `0` / `ERR_CONNECTION_REFUSED`:** Backend isn't running, wrong port (`8080`), or `BASE_URL` in `src/api/api.js` was altered.
     - **CORS error:** Check `CorsConfig.java` and `SecurityConfig.java`.
     - **Status `404 Not Found`:** URL path mismatch between `src/api/*.js` and `@RequestMapping` / `@GetMapping` in the Spring Controller (or wrong ID).
     - **Status `405 Method Not Allowed`:** HTTP method mismatch (e.g. frontend sent `POST` but controller expects `PUT` or `PATCH`).
     - **Status `400 Bad Request`:** Missing/wrong JSON field name, invalid date, wrong PIN, or validation rule triggered (`GlobalExceptionHandler.java`).
     - **Status `500 Internal Server Error`:** Look at the **Spring Boot terminal stack trace** — scroll to the first line mentioning `com.temptech.clinicflow...` to jump straight to the broken line!
3. **App loads, no error, but wrong behavior (Logic bug):**
   - Use the **Feature-to-File Map** below to open the Page → API → Controller → Service and check the numbered `// Step 1`, `// Step 2` comments.

---

## 2. Complete Feature-to-File Map

Every feature follows the exact same 5-step path:
**React Page** → **`clinicFlowStore.js`** → **`src/api/*.js`** → **Spring Controller** → **Spring Service / Repository**

| Feature | Owner | Frontend Page (`frontend/clinicflow/src/`) | API File (`src/api/`) | Backend Controller (`.../controller/`) | Backend Service (`.../service/`) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Login & Register** | Malig-on | `pages/auth/LoginPage.jsx`, `RegisterPage.jsx`, `context/AuthContext.jsx` | `authApi.js`, `services/auth.service.js` | `AuthController.java` | `AuthService.java` |
| **Feature 1: Patient Profile** | Malig-on | `pages/patient/ProfilePage.jsx` | `patientApi.js` | `PatientController.java` | `AuthService.java` |
| **Feature 2: Book Appointment & Slots** | Malig-on | `pages/patient/BookAppointmentPage.jsx` | `appointmentApi.js`, `doctorServiceApi.js` | `AppointmentController.java`, `TimeSlotController.java` | `AppointmentService.java` |
| **Feature 3: Billing & Simulated Wallet** | Malig-on | `pages/patient/BillingPage.jsx` | `paymentApi.js`, `walletApi.js` | `PaymentController.java`, `WalletController.java` | `PaymentService.java`, `WalletService.java` |
| **Feature 4: Notifications** | Lepon | `pages/patient/NotificationsPage.jsx` | `notificationApi.js` | `NotificationController.java` | `NotificationService.java` |
| **Feature 5 & 6: My Queue & History** | Lepon | `pages/patient/MyQueuePage.jsx` | `myQueueApi.js`, `appointmentApi.js` | `PatientQueueController.java`, `VisitHistoryController.java` | `QueueService.java`, `AppointmentService.java` |
| **Feature 7: Services & Doctors** | Padilla | `pages/staff/ServicesPage.jsx` | `serviceApi.js`, `doctorApi.js`, `doctorServiceApi.js` | `ClinicServiceController.java`, `DoctorController.java`, `DoctorServiceController.java` | *(uses repositories directly)* |
| **Feature 8: Staff Queue Control** | Padilla | `pages/staff/QueueManagementPage.jsx` | `queueApi.js` | `QueueController.java` | `QueueService.java` |
| **Feature 9: Reports & Analytics** | Padilla | `pages/staff/ReportsPage.jsx` | `reportApi.js` | `ReportController.java` | `ReportService.java` |
| **Staff Appointments & Verification** | Padilla | `pages/staff/AppointmentsPage.jsx` | `appointmentApi.js`, `paymentApi.js` | `AppointmentController.java`, `PaymentController.java` | `AppointmentService.java`, `PaymentService.java` |
| **Staff Patients & Accounts** | Padilla | `pages/staff/PatientsPage.jsx`, `StaffAccountsPage.jsx` | `patientApi.js`, `staffApi.js` | `StaffPatientController.java`, `StaffAccountController.java` | `AuthService.java` |

---

## 3. Common Ways a Professor Breaks Code (and How to Fix Fast)

| Symptom | Likely Cause | Where to Check & Fix |
| :--- | :--- | :--- |
| Spring Boot fails to start: `Consider defining a bean of type ...` | `@Service`, `@RestController`, or `@Repository` annotation was removed | Re-add `@Service` on the Service class or `@RestController` on the Controller |
| Spring Boot fails to start: `Communications link failure` / `Access denied` | MySQL is stopped or `application.properties` URL/username/password was changed | Start MySQL (XAMPP/WAMP/MySQL service) and verify `backend/clinicflow/src/main/resources/application.properties` |
| Clicking a button gives **404 Not Found** | URL typo in `src/api/*.js` or `@RequestMapping` / `@GetMapping` / `@PostMapping` | Compare the exact URL path in `src/api/*.js` against the Controller's `@RequestMapping` + method mapping |
| Clicking a button gives **405 Method Not Allowed** | Wrong HTTP verb (`GET` vs `POST` vs `PUT` vs `PATCH`) | Match `api.get/post/put/patch` in `src/api/*.js` to `@GetMapping/@PostMapping/@PutMapping/@PatchMapping` |
| Backend receives `null` for request body fields | `@RequestBody` was removed, or JSON key name has a typo | Check `@RequestBody` in the Controller and make sure frontend payload keys match `req.get("...")` in the Service |
| Backend receives `null` for URL ID or query param | `@PathVariable` or `@RequestParam` was removed or name doesn't match `{id}` | Make sure `@PathVariable Integer id` matches `"/{id}"` and `@RequestParam` matches `?patientId=...` |
| Changes don't save to MySQL | `repository.save(...)` was deleted or `@Transactional` was removed | Check the `// Step ...` save lines in the Service class |
| Form submits and reloads the whole browser page | `e.preventDefault()` was removed from `handleSubmit` / `handleBook` | Add `e.preventDefault();` as the first line of the `onSubmit` handler |
| Button action happens before API finishes / UI doesn't refresh | `await` was removed before an `async` call or `refreshClinicFlowStore()` was removed | Check `await` in the page handler and in `clinicFlowStore.js` |
| Blank white screen on frontend | Broken `import` / missing `export` / JSX syntax error / wrong route | Open Browser Console (`F12`) — the very first red error tells you the exact file and line |
| "Unable to reach the ClinicFlow backend" | Backend stopped, wrong port, or `BASE_URL` changed in `src/api/api.js` | Ensure Spring Boot is running on port `8080` and `api.js` points to `http://localhost:8080/api` |
| Validation stopped working (e.g. allows past date, full slot, wrong PIN, or insufficient wallet balance) | An `if (...) { throw new IllegalArgumentException(...); }` block was deleted or flipped (`<` changed to `>`) | Open the matching Service (`AppointmentService.java`, `WalletService.java`, `PaymentService.java`) and verify the validation steps |

---

## 4. Simulated Clinic Wallet — Demo Script for Your Defense

If your professor asks to test the **Simulated Wallet** (balance comparison + security):

1. Log in as a **Patient** → open **Payment & Billing** (`BillingPage.jsx`).
2. Point out the **Simulated Clinic Wallet** card (starts at **₱1,000**, default demo PIN **`1234`**).
3. **Demo Insufficient Balance Check:**
   - Book a service whose fee is higher than the current balance (or pay down the balance first), select **Clinic Wallet**, and try to pay → blocked with an **Insufficient wallet balance** message.
4. **Demo Top-Up (Simulated Cash-In):**
   - Type any amount (e.g., `500`) and click **Top Up** → balance updates immediately and records a `TOP_UP` entry in the **Ledger** (`Balance Before → Balance After`).
5. **Demo Security PIN Check (Doesn't Go Straight Through):**
   - Enter a **wrong PIN** (e.g., `9999`) → backend (`WalletService.java`) blocks it: *"Incorrect Wallet PIN. Payment was blocked for security."*
   - Enter the **correct PIN** (`1234`) → deducts fee from wallet, logs a `PAYMENT` entry in the **Ledger** with a generated `WAL-...` reference, and sets status to **`For Verification`** (NOT straight to `Paid`).
6. **Demo Staff Comparison & Verification:**
   - Log in as **Staff** → open **Appointments** (`AppointmentsPage.jsx`) → compare the `Clinic Wallet` + `Ref: WAL-...` record and click **Verify & Mark Paid** → status becomes **`Paid`** and patient gets a confirmation notification.
