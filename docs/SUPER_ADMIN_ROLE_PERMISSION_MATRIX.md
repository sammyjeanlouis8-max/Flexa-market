# Super Admin — Role Permission Matrix

Server-side enforcement only. Frontend checks are never authoritative.

| Resource / Action | Moderator | Support | Admin | Finance Admin | Super Admin | Security (SA) |
|-------------------|-----------|---------|-------|---------------|-------------|---------------|
| Action queue (scoped) | R | — | R/W | R/W | R/W | R/W |
| Listing moderation | R/W | — | R/W | R/W | R/W | R/W |
| User flag/restrict | R/W* | — | R/W* | R/W* | R/W | R/W |
| KYC decide / verify | — | — | W | W | W | W |
| KYC document URLs | — | — | — | — | R | R |
| Payments mark-verified | — | — | — | W | W | — |
| Finance stats | — | — | R† | R | R | — |
| Global traffic | — | — | R‡ | — | R | — |
| Password reset initiate | — | — | — | — | W | W |
| Soft-delete user | — | — | — | — | W | W |
| Role assignment | — | — | — | — | W | — |
| AI Control | — | — | — | — | R/W | — |
| Search intelligence | — | — | R§ | — | R | — |
| MFA enroll (self) | W | W | W | W | W | W |
| Audit log read | scoped | — | scoped | scoped | global | global |

\* Cannot moderate protected staff accounts.  
† Requires `hasFinanceAdminAccess`.  
‡ Only when admin has global country scope.  
§ Per `adminAiControl` route guards (admin/superadmin as implemented).

## Geographic scope

All non–Super Admin roles with country/department/city assignments are limited to:

- Users, products/listings, orders/payments, reports, support tickets, professional applications, identity subjects, deliveries, and financial aggregates inside that scope.

## Critical action step-up

When MFA is **enabled** for an administrator, these require `X-Admin-Mfa-Code` or `mfaCode`:

- Password reset initiate  
- Soft-delete user  
- Payment mark-verified  

Unenrolled administrators are **not** locked out (soft migration).
