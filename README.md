# AI CRM Automation System — Frontend Web Application

<p align="center">
  <img src="https://assets.vercel.com/image/upload/v1662130559/nextjs/Icon_light_background.png" width="90" alt="Next.js Logo" />
</p>

<p align="center">
  <b>Giao diện Web Ứng dụng Quản trị và Tự động hóa CRM thông minh</b><br>
  Xây dựng trên nền tảng <b>Next.js 15+ (App Router)</b>, <b>React 19</b>, <b>TailwindCSS v4</b>, <b>Radix UI / Shadcn</b> và <b>TanStack React Query</b>.
</p>

---

## 📌 1. Giới thiệu tổng quan

**CRM Automation Frontend** là phân hệ giao diện người dùng trực quan, hiện đại được thiết kế dành riêng cho nhân viên kinh doanh (Sales Reps) và cấp quản lý (Admins/Managers). Ứng dụng cung cấp bảng điều khiển trung tâm giúp theo dõi toàn diện phễu khách hàng tiềm năng, tương tác với các phân tích AI theo thời gian thực (Đánh giá sơ bộ, Làm giàu dữ liệu, Chấm điểm tiềm năng), thiết kế chuỗi kịch bản chăm sóc khách hàng đa bước và duyệt xét các tác vụ thông minh (Human-in-the-Loop).

---

## 🚀 2. Công nghệ cốt lõi

- **Framework**: [Next.js](https://nextjs.org/) (App Router, Server & Client Components, TypeScript 5).
- **Thư viện UI**: [React 19](https://react.dev/), [TailwindCSS v4](https://tailwindcss.com/), Radix UI Primitives, Lucide Icons.
- **Quản lý State & Server Cache**: [TanStack React Query v5](https://tanstack.com/query/latest) giúp tự động refetch, optimistic updates và đồng bộ dữ liệu API mượt mà.
- **HTTP Client**: [Axios](https://axios-http.com/) với interceptors tự động đính kèm Bearer JWT Token và xử lý lỗi đồng nhất.
- **Form & Validation**: [React Hook Form](https://react-hook-form.com/) kết hợp [Zod](https://zod.dev/) schema validation.
- **Phong cách thiết kế**: Clean Enterprise Dashboard, Dark/Light theme ready, Responsive thích ứng mọi độ phân giải màn hình.

---

## 🖥️ 3. Các phân hệ chức năng đang có trên main

### 1. Executive Dashboard (`/`)
- Hiển thị danh sách lead gần đây, trạng thái lead trong phần dữ liệu đã tải và số review tasks đọc được từ API.
- Đây là dashboard overview ban đầu, **chưa phải dashboard KPI read model toàn hệ thống**. Các số liệu chuyển đổi/workflow/customer-health cần được lấy từ backend dashboard APIs trước khi được xem là KPI toàn workspace.

### 2. Lead Pipeline (`/leads`, `/qualification`)
- Quản lý Lead, nguồn, owner, vòng đời và trang chi tiết.
- Hiển thị qualification, enrichment/scoring history khi backend có kết quả.
- Enrichment hiện có backend mock adapter cho development/test; không được hiểu là đã kết nối provider enrichment production.

### 3. Follow-up Cadence (`/follow-ups`)
- Quản lý sequence, steps, enrollment và execution history.
- Backend hiện chỉ hỗ trợ delivery action `EMAIL / SEND_EMAIL`; các kênh SMS/Webhook chưa được triển khai như adapter gửi thật và active unsupported actions bị backend từ chối.

### 4. Customers & Segmentation (`/customers`, `/customers/[id]`, `/segments`)
- Danh sách/chi tiết customer và phân khúc theo rule.
- Hiển thị churn assessment history và account-health history.
- Có thao tác gắn/bỏ cờ Strategic Account; backend giới hạn theo Admin hoặc Sales sở hữu customer.
- Phần Customer 360 hợp nhất, Conversation Intelligence và Feedback tabs chưa có trong frontend main tại thời điểm README này được cập nhật.

### 5. Human Review & Data Cleaning (`/review`, `/data-cleaning`)
- Hộp thư xử lý ReviewTask.
- Tạo scan, xem finding và gửi yêu cầu apply các thay đổi được backend revalidate.

### 6. T12 workbenches
- Next Best Action: `/next-best-actions`
- Quote & Proposal: `/quotes`
- Contract Renewal: `/renewals`
- Sales Meetings: `/sales-meetings`

### 7. Authentication (`/login`, `/register`)
- Đăng nhập và đăng ký tài khoản theo role mặc định do backend quyết định.
- Backend có API Admin user management; giao diện quản trị users chưa có route riêng trên frontend main.

### Phạm vi chưa nên coi là nghiệm thu
- Dashboard backend read models và KPI toàn workspace.
- CustomerTask user-facing lifecycle và WorkflowRun history/detail screens.
- Conversation Intelligence / Customer Feedback UI.
- Admin user-management UI.
- Live n8n import/runtime evidence cho 15 workflows.

Các hạn chế trên là các phần chưa có trên frontend main hoặc chưa có bằng chứng nghiệm thu; không suy ra chúng đã hoàn tất chỉ từ workflow JSON hoặc backend service.

---

## 📁 4. Cấu trúc thư mục

```text
crm-automation-frontend/
├── app/                         # Next.js App Router
│   ├── customers/               # Customer list/detail
│   ├── data-cleaning/           # Data Cleaning workbench
│   ├── follow-ups/              # Sequences, enrollments and execution history
│   ├── leads/                   # Lead list/detail
│   ├── login/, register/        # Authentication
│   ├── next-best-actions/       # WF10
│   ├── qualification/           # Lead qualification workbench
│   ├── quotes/                  # WF12
│   ├── renewals/                # WF13
│   ├── review/                  # Human review
│   ├── sales-meetings/          # WF11
│   ├── segments/                # Customer segmentation
│   └── page.tsx                 # Dashboard overview
├── components/                  # Reusable UI and workbench components
├── hooks/                       # Custom React hooks
├── lib/                         # HTTP client and shared utilities
├── services/                    # Backend API service layer
├── types/                       # TypeScript API/domain contracts
├── public/                      # Static assets
└── package.json
```

---
 
## 🛠️ 5. Hướng dẫn cài đặt & Khởi chạy

### Yêu cầu tiên quyết:
- **Node.js**: >= 20.x
- **Package Manager**: `pnpm` (khuyên dùng)
- **Backend Service**: Đang chạy tại `http://localhost:3000`

### Bước 1: Cài đặt Dependencies
```bash
pnpm install
```

### Bước 2: Cấu hình Biến môi trường (`.env.local`)
Tạo file `.env.local` tại thư mục gốc frontend:
```env
# Địa chỉ URL của Backend NestJS
NEXT_PUBLIC_API_URL=http://localhost:3000/api

# Hoặc Backend nội bộ khi gọi SSR
BACKEND_INTERNAL_URL=http://localhost:3000/api
```

### Bước 3: Khởi động Development Server
```bash
pnpm dev
```
Mở trình duyệt và truy cập: **`http://localhost:3001`** (hoặc `http://localhost:3000` nếu cổng 3000 chưa bị chiếm bởi backend).

### Bước 4: Kiểm tra Linting & Build Production
```bash
# Kiểm tra linting
pnpm lint

# Build bản phát hành production
pnpm build

# Khởi chạy production server
pnpm start
```

---

## 📄 6. Bản quyền & Đóng góp
Dự án được xây dựng và duy trì bởi nhóm phát triển AI CRM Automation.
Mọi thắc mắc hoặc đề xuất tính năng vui lòng gửi Pull Request hoặc liên hệ qua kênh trao đổi nội bộ của nhóm.
