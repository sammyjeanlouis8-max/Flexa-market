# Flexa Control — Feature Inventory (Enterprise Audit)

Branch: `cursor/flexa-control-enterprise-complete-9d45`  
Generated during A–Z Flexa Control Enterprise implementation.  
Legend: **Web** / **Android** / **iOS** use the same Expo native codebase unless noted. Device QA may still be BLOCKED without emulator/dev client.

| Feature | Web | Native | Backend | DB / source | Permissions | Gaps / notes | Status |
|---|---|---|---|---|---|---|---|
| Command Center dashboard | AdminControlCenterDashboard | CommandCenterDashboard | GET `/admin/stats`, `/admin/analytics/traffic`, `/admin/platform-revenue` | users, listings, boosts, visits, deliveries, support, appeals | moderator+ (revenue: superadmin) | Enterprise KPIs expanded; country merge | PARTIAL→improved |
| Country analytics normalize | same | same | `countryCanonical` + analytics merge | site visits / users.country | admin | Read-time merge only; no destructive migration | PASS (unit) |
| Users | Admin users panels | `/admin/users` AdminActionList | `/admin/users`, ban/unban/restrict/verify | users | users / moderator+ | Detail deep-links limited on native | PARTIAL |
| Listings / products | Admin listings | `/admin/listings` | `/admin/listings`, remove, feature | listings | listings / moderator+ | Bulk actions incomplete | PARTIAL |
| Moderation | AdminModerationCenter | `/admin/moderation` | `/admin/moderation*` | reports, listings | moderation | Unified AI evidence UI incomplete | PARTIAL |
| Boosts / ads | `/admin?tab=boosts` | `/admin/boosts` | `/admin/boosts`, approve/reject | boosts | boosts / admin | Native IAP packages separate (customer) | PARTIAL |
| Promo videos | was wrongly `/videos` → fixed to admin | `/admin/promo-videos` | `/admin/boosts` (video campaigns) | listings.boost_video_url, boosts | admin | Dedicated video moderation evidence TBD | PARTIAL |
| Support | `/admin/support` | `/admin/support` + `/admin/support/:id` | `/support/threads*` | support_threads | reports / support+ | Was opening customer `/support/:id` — fixed | PASS (routing) |
| Drivers | AdminDriverApplications | `/admin/driver-applications` | `/admin/delivery/applications*` | driver_applications | admin | Not customer driver-dashboard | PASS (routing) |
| Deliveries | AdminDeliveriesPage | `/admin/deliveries` | `/admin/delivery/list` | deliveries | admin | Live GPS ops partial | PARTIAL |
| Wholesale | web wholesale admin | `/admin/wholesale` wired | `/wholesale/admin/*` | wholesale schema | listings / wholesale access | Warehouse UI depth TBD | PARTIAL |
| Beauty | web beauty admin | `/admin/beauty` wired | `/beauty/admin/*` | beauty schema | superadmin on many routes | Role parity vs moderator TBD | PARTIAL |
| Services | web services admin | `/admin/services` wired | `/services/admin/*` | services schema | superadmin on many routes | Live ops map TBD | PARTIAL |
| Restaurants | web restaurants admin | `/admin/restaurants` wired | `/admin/restaurants*` | restaurants | superadmin | Full menu admin TBD | PARTIAL |
| Auto Parts | web autoparts admin | `/admin/autoparts` wired | `/autoparts/admin/*` | autoparts | admin/moderator | Visual search admin TBD | PARTIAL |
| Orders | `/admin/orders` | `/admin/orders` | `/admin/orders-overview`, cancel | transactions | admin | Full lifecycle UX TBD | PARTIAL |
| Finance / revenue | platform revenue panels | payments tab | `/admin/platform-revenue` | transactions, boosts | superadmin / finance | Expense fabrication forbidden — not shown | PARTIAL |
| Subscriptions | VIP panel | `/admin/vip-subscriptions` | `/admin/subscriptions*` | vendor_subscriptions | superadmin | Module-specific sub matrix TBD | PARTIAL |
| Appeals / reports | panels | `/admin/appeals`, `/admin/reports` | `/admin/appeals`, `/admin/reports` | admin_appeals, reports | moderator+ | Case timeline depth TBD | PARTIAL |
| Team / RBAC | admin team | `/admin/team` | `/admin/admins`, set-role/scope | users.role, admin scopes | superadmin | MFA enrollment UI TBD | PARTIAL |
| Audit logs | AdminAuditPanel | `/admin/security` | `/admin/logs`, auditLogger | admin_logs, audit_logs | logs | Immutable delete protection exists server-side | PARTIAL |
| Push / broadcast | push + email + SMS | native compose | `/admin/push*`, broadcast | notifications | admin / superadmin | Mass-send confirm present | PARTIAL |
| AI Control | scattered | not dedicated screen | Gemini server libs | flexa AI usage | superadmin | Dedicated AI Control Center TBD | FAIL/PARTIAL |
| Emergency controls | platform settings | not dedicated | platform_settings | platform_settings | superadmin | Explicit emergency CC TBD | FAIL/PARTIAL |
| System health | limited | not dedicated | health endpoints scattered | n/a | superadmin | Unified health board TBD | FAIL/PARTIAL |
| Global admin search | limited | not dedicated | per-module list APIs | indexed tables | role scoped | Unified search engine TBD | FAIL/PARTIAL |
| Customer wallet / MonCash / FM Card native | n/a (web legacy) | customer routes → NativeWalletUnavailable | admin may still inspect legacy rows | promo_wallet, flex_card | finance admin | Must not restore customer wallet UX | PASS (non-restore) |

## Routing corrections (req §3)

| Bad destination | Correct admin destination |
|---|---|
| Web promo module → `/videos` | `/admin?tab=boosts` |
| Native support row → `/support/:id` | `/admin/support/:id` |
| Boosts / videos / drivers catalog | Already `/admin/boosts`, `/admin/promo-videos`, `/admin/driver-applications` / deliveries |

## PR #241

Inspected as merged/closed prior to this branch. No open merge conflict block for Control Center base; work continues on enterprise branch without reverting prior Control / wallet neutralization.
