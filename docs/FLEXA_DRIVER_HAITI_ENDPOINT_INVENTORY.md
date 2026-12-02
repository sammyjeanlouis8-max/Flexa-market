# Flexa Driver Haiti — API Endpoint Inventory

Base prefix: `/api` (mounted delivery router).

## Driver application

| Method | Path | Auth | Notes |
|--------|------|------|-------|
| GET | `/delivery/application` | user | Application + driver status |
| GET | `/driver/my-application` | user | Alias |
| PUT | `/delivery/application/draft` | user | Draft save |
| POST | `/delivery/apply` | user | Submit for review |
| POST | `/delivery/application/upload` | user | Private doc upload |
| GET | `/delivery/application/document` | user/admin | Private doc serve |

## Admin driver ops

| Method | Path | Auth | Notes |
|--------|------|------|-------|
| GET | `/admin/delivery/applications` | admin | List |
| PATCH | `/admin/delivery/applications/:id/approve` | admin | |
| PATCH | `/admin/delivery/applications/:id/reject` | admin | |
| PATCH | `/admin/delivery/applications/:id/request-changes` | admin | **Single consolidated handler** |
| PATCH | `/admin/delivery/applications/:id/suspend` | admin | |
| PATCH | `/admin/delivery/applications/:id/unsuspend` | admin | |
| PATCH | `/admin/delivery/applications/:id/reactivate` | admin | |

## Driver operations

| Method | Path | Auth | Notes |
|--------|------|------|-------|
| GET | `/delivery/browse` | driver | Available pool |
| GET | `/delivery/available` | driver | |
| GET | `/delivery/my` | driver | Assigned (no returnCode) |
| GET | `/delivery/:id/driver-view` | assigned driver | No buyer PIN |
| POST | `/delivery/:id/accept` | active+online | Atomic claim + crypto PIN |
| PATCH | `/delivery/:id/status` | assigned driver | Transition matrix |
| POST | `/delivery/:id/verify-code` | assigned driver | PIN gate + atomic complete |
| POST | `/delivery/:id/report-buyer-absent` | driver | |
| POST | `/delivery/:id/driver-return` | driver | Seller return code |
| POST | `/delivery/:id/confirm-buyer-return` | driver | Return code gate |
| POST | `/delivery/:id/seller-closed` | driver | |
| POST | `/delivery/:id/report-failed` | driver | Failed pickup + return code |
| POST | `/delivery/:id/confirm-return` | driver | Return code gate |
| POST | `/delivery/:id/driver-cancel` | driver | |
| PATCH | `/delivery/driver/location` | driver | Online/offline + GPS |
| GET | `/delivery/driver/zones` | auth | Haiti geography |
| GET | `/delivery/driver/stats` | driver | HTG earnings |
| GET | `/driver/delivery-history` | driver | |

## Buyer / seller / pricing / admin deliveries

| Method | Path | Notes |
|--------|------|-------|
| POST | `/delivery/:id/reschedule` | Buyer; rotates PIN; driver not notified of PIN |
| GET | `/delivery/tracking/:id` | Buyer PIN only to buyer; returnCode only to seller |
| POST | `/delivery/calculate-price` | Server pricing |
| POST | `/delivery` | Create delivery |
| GET | `/admin/deliveries` | Admin list |
| POST | `/admin/deliveries/:id/cancel` | Admin |
| POST | `/admin/deliveries/:id/force-complete` | Admin exception |
| GET | `/admin/drivers/live` | Live map |
| DELETE | `/users/me` | Account deletion (password) |

## Driver status transitions (`PATCH /delivery/:id/status`)

| From | Allowed next |
|------|----------------|
| `driver_assigned` | `arrived_pickup`, `picked_up` |
| `arrived_pickup` | `picked_up` |
| `picked_up` | `on_the_way` |
| `on_the_way` | `arrived` |

Completion is **only** via `POST /verify-code` (or admin force-complete / seller-verify-code).
