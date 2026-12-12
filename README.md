# Blog & Article Management API

A RESTful Blog & Article Management backend built with **Node.js**, **Express.js**, **MongoDB**, **Mongoose**, **bcryptjs**, and **JSON Web Tokens (JWT)**.

## Features

- **Authentication & Authorization**
  - User registration with bcrypt password hashing (`bcryptjs`) and duplicate email prevention.
  - Self-assigned `admin` role prevention during registration (all registered accounts default to `user`).
  - JWT-based authentication for protected endpoints and role-based access control (`admin` vs `user`).
- **Category Management**
  - Admin-only creation, update, and deletion of categories.
  - Public listing of active categories.
  - Prevention of assigning `inactive` categories to new posts.
- **Post Management & Publishing Workflow**
  - Authors can create posts as `draft` or `published` (author `user_id` is always derived from the verified JWT).
  - Automatic `publishedAt` timestamp on first publication, preserved across subsequent updates.
  - Strict ownership enforcement for updating, deleting, status changes, and viewing unpublished drafts.
  - Public listing returns only `published` posts with pagination, full-text regex search (title & content), category/tag filtering, and sorting (`createdAt`, `publishedAt`, `title`, `asc`/`desc`).
- **Centralized Error Handling & Validation**
  - MongoDB ObjectId validation before queries.
  - Standardized JSON error responses without exposing internal stack traces or database internals.

## Project Structure

```text
├── config/
│   └── db.js
├── controllers/
│   ├── authController.js
│   ├── categoryController.js
│   └── postController.js
├── middleware/
│   ├── authMiddleware.js
│   └── errorMiddleware.js
├── models/
│   ├── Category.js
│   ├── Post.js
│   └── User.js
├── routes/
│   ├── authRoutes.js
│   ├── categoryRoutes.js
│   └── postRoutes.js
├── scripts/
│   └── seedAdmin.js
├── tests/
│   └── api.test.js
├── utils/
│   └── validators.js
├── .env
├── .env.example
├── .gitignore
├── app.js
├── package.json
├── postman_collection.json
└── server.js
```

## Prerequisites

- **Node.js** (v18+ recommended)
- **MongoDB** (local MongoDB Community Server or MongoDB Atlas URI)

## Installation & Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Update `.env` (or copy `.env.example` to `.env`):
   ```env
   PORT=5000
   MONGO_URI=mongodb://127.0.0.1:27017/blog_management_api
   JWT_SECRET=your_super_secret_jwt_key_here
   JWT_EXPIRES_IN=7d
   NODE_ENV=development
   ```

3. **Seed an Admin User (for Category management):**
   Because public registration does not allow creating admin accounts, seed an admin user with:
   ```bash
   npm run seed:admin
   ```
   Optional environment overrides: `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`.

4. **Run the server:**
   - Development mode (with `nodemon`):
     ```bash
     npm run dev
     ```
   - Production mode:
     ```bash
     npm start
     ```

5. **Run automated integration tests:**
   ```bash
   npm test
   ```
   The test suite uses `mongodb-memory-server` and `supertest` to test all endpoints, business rules, and security checks against an isolated in-memory MongoDB instance.

## API Endpoints

### Authentication
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public | Register a new user (`role` is always `user`) |
| `POST` | `/api/auth/login` | Public | Login and receive a JWT |
| `GET` | `/api/profile` | Private | Get the logged-in user's profile |

### Categories
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/categories` | Admin | Create a category |
| `GET` | `/api/categories` | Public | Get all active categories |
| `PUT` | `/api/categories/:id` | Admin | Update a category |
| `DELETE` | `/api/categories/:id` | Admin | Delete a category |

### Posts
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/posts` | Private | Create a post (draft or published) |
| `GET` | `/api/posts` | Public | Get all published posts (paginated, searchable, filterable, sortable) |
| `GET` | `/api/posts/my-posts` | Private | Get all posts belonging to the logged-in user |
| `GET` | `/api/posts/:id` | Public / Author | Get post details (unpublished drafts only visible to their author) |
| `PUT` | `/api/posts/:id` | Author | Update own post |
| `DELETE` | `/api/posts/:id` | Author | Delete own post |
| `PATCH` | `/api/posts/:id/status` | Author | Change post status (`draft` / `published`) |

### Query Parameters for `GET /api/posts`
- `page`: Page number (default: `1`)
- `limit`: Results per page, `1–100` (default: `10`)
- `search`: Case-insensitive search across `title` and `content`
- `category`: Filter by Category ObjectId
- `tags`: Filter by tag(s), e.g., `tags=nodejs` or `tags=nodejs,express`
- `sortBy`: `createdAt`, `publishedAt`, or `title` (default: `publishedAt`)
- `order`: `asc` or `desc` (default: `desc`)

Example:
```text
GET /api/posts?page=1&limit=10&search=nodejs&category=65abc123...&sortBy=publishedAt&order=desc
```

## Postman Collection

Import `postman_collection.json` into Postman. Collection scripts automatically store `userToken`, `otherUserToken`, `adminToken`, `categoryId`, `postId`, and `draftPostId` as collection variables when you execute the requests in order.
