# Backend Internship Projects

Three backend projects built during my backend development internship. All have automated tests.

| Project | Stack | Tests |
|---|---|---|
| task2-crud-api | Node.js, Express, SQLite, Joi | 9 |
| task3-websocket-hub | Socket.io, Redis | 5 |
| task4-microservices | JWT, RBAC, RabbitMQ, PostgreSQL, Docker Compose | 21 |

## What each project shows

- **Task 2:** CRUD API with validation middleware and SQL injection protection
- **Task 3:** Real-time chat rooms, Redis presence and history, timestamped logs
- **Task 4:** JWT authentication, role-based access, async orders through RabbitMQ

## How to run

**Task 2**
npm install, then npm start, then npm test

**Task 3** (Docker Desktop must be running)
docker compose up -d, then npm install, npm start, npm test

**Task 4** (Docker Desktop must be running)
Copy .env.example to .env, then docker compose up -d --build, then npm install and npm run test:e2e

## Author

Amna Amjad - amnatech640@gmail.com