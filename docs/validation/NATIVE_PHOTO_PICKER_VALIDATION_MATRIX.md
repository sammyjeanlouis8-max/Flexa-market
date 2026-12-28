# Native Photo Picker — Final Validation Matrix

Statuses used: **PASS** · **FAIL** · **NOT RUN** · **NOT APPLICABLE**

Code-level / automated checks may be PASS. Interactive device steps are NOT RUN when no simulator/device was available.

| Module | Screen | Navigation | Source file | Native picker | Camera | Multi | Upload | Persistence | iOS | Android | Screenshot | Remaining |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Wholesale | Add product | Seller → New | `app/wholesale/seller/new.tsx` | PASS (code) | PASS (code) | PASS (code) | PASS (code) | PASS (draft) | NOT RUN | NOT RUN | NOT RUN | Device QA |
| Wholesale | Edit product | Seller → product edit | `app/wholesale/seller/products/[id]/edit.tsx` | PASS (code) | PASS (code) | PASS (code) | PASS (code) | PASS (code) | NOT RUN | NOT RUN | NOT RUN | Device QA |
| Wholesale | Warehouse | Seller → Warehouse | `app/wholesale/seller/warehouse.tsx` | PASS (code) | PASS (code) | PASS (code) | PASS (code) | PASS (API photos) | NOT RUN | NOT RUN | NOT RUN | Device QA |
| Wholesale | Settings branding | Seller → Settings | `app/wholesale/seller/settings.tsx` | PASS (code) | PASS (code) | NOT APPLICABLE | PASS (code) | PASS (API) | NOT RUN | NOT RUN | NOT RUN | Device QA |
| Wholesale | Media library | Seller → Media | `app/wholesale/seller/media.tsx` | NOT APPLICABLE | NOT APPLICABLE | NOT APPLICABLE | NOT APPLICABLE | NOT APPLICABLE | NOT APPLICABLE | NOT APPLICABLE | NOT APPLICABLE | Read-only |
| Restaurant | Register | Restaurant → Add | `app/restaurant/add.tsx` | PASS (code) | PASS (code) | PASS (code) | PASS (code) | PASS (code) | NOT RUN | NOT RUN | NOT RUN | Device QA |
| Restaurant | Settings | Owner → Settings | `app/restaurant/owner/settings.tsx` | PASS (code) | PASS (code) | PASS (code) | PASS (code) | PASS (code) | NOT RUN | NOT RUN | NOT RUN | Device QA |
| Restaurant | Dishes | Owner → Dishes | `app/restaurant/owner/dishes.tsx` | PASS (code) | PASS (code) | PASS (code) | PASS (code) | PASS (code) | NOT RUN | NOT RUN | NOT RUN | Device QA |
| Restaurant | Identity | Owner → Identity | `app/restaurant/owner/identity.tsx` | PASS (code) | PASS (code selfie-only) | NOT APPLICABLE | PASS (multipart private) | PASS (code) | NOT RUN | NOT RUN | NOT RUN | Device QA |
| Beauty | Onboarding | Beauty → Onboarding | `app/beauty/onboarding.tsx` | PASS (code) | PASS (code) | PASS (code) | PASS (code) | PASS (code) | NOT RUN | NOT RUN | NOT RUN | Device QA |
| Beauty | Services | Center → Services | `app/beauty/center-services.tsx` | PASS (code) | PASS (code) | PASS (code) | PASS (code) | PASS (code) | NOT RUN | NOT RUN | NOT RUN | Device QA |
| Beauty | Portfolio | Center → Portfolio | `app/beauty/center-portfolio.tsx` | PASS (code) | PASS (code) | PASS (code) | PASS (code) | PASS (code) | NOT RUN | NOT RUN | NOT RUN | Device QA |
| Beauty | Staff | Center → Staff | `app/beauty/center-staff.tsx` | PASS (code) | PASS (code) | PASS (code) | PASS (code) | PASS (code) | NOT RUN | NOT RUN | NOT RUN | Device QA |
| Services | Onboarding | Services → Onboarding | `app/services/onboarding.tsx` | PASS (code) | PASS (code) | PASS (code) | PASS (code) | PASS (code) | NOT RUN | NOT RUN | NOT RUN | Device QA |
| Services | Services | Center → Services | `app/services/center-services.tsx` | PASS (code) | PASS (code) | PASS (code) | PASS (code) | PASS (code) | NOT RUN | NOT RUN | NOT RUN | Device QA |
| Services | Portfolio | Center → Portfolio | `app/services/center-portfolio.tsx` | PASS (code) | PASS (code) | PASS (code) | PASS (code) | PASS (code) | NOT RUN | NOT RUN | NOT RUN | Device QA |
| Services | Staff | Center → Staff | `app/services/center-staff.tsx` | PASS (code) | PASS (code) | PASS (code) | PASS (code) | PASS (code) | NOT RUN | NOT RUN | NOT RUN | Device QA |
| Services | Quote attachments | Services → Quote | `app/services/quote.tsx` | NOT APPLICABLE | NOT APPLICABLE | NOT APPLICABLE | NOT APPLICABLE | NOT APPLICABLE | NOT APPLICABLE | NOT APPLICABLE | NOT APPLICABLE | No API field |
| Autoparts | Register store | Autoparts → Register | `app/autoparts/register.tsx` | PASS (code) | PASS (code) | PASS (code) | PASS (code) | PASS (draft+API) | NOT RUN | NOT RUN | NOT RUN | Device QA |
| Autoparts | Add product | Autoparts → Add | `app/autoparts/add-product.tsx` | PASS (code) | PASS (code) | PASS (code) | PASS (code) | PASS (draft) | NOT RUN | NOT RUN | NOT RUN | Device QA |
| Autoparts | Part request | Autoparts → Request | `app/autoparts/request.tsx` | PASS (code) | PASS (code) | PASS (code) | PASS (code) | PASS (API photos) | NOT RUN | NOT RUN | NOT RUN | Device QA |
| Autoparts | Smart Scan | Autoparts → Scan | `app/smart-scan.tsx` | PASS (code) | PASS (code) | NOT APPLICABLE | PASS (scan API) | NOT APPLICABLE | NOT RUN | NOT RUN | NOT RUN | Device QA |
| Cross | Chat media | Inbox → Chat | `app/chat/[id].tsx` | PASS (code) | PASS (code) | NOT APPLICABLE | PASS (code) | PASS (messages) | NOT RUN | NOT RUN | NOT RUN | Device QA |
| Cross | KYC | Profile → KYC | `app/kyc.tsx` | PASS (doc) | PASS (selfie camera-only) | NOT APPLICABLE | PASS (multipart) | PASS (status) | NOT RUN | NOT RUN | NOT RUN | Device QA |

## Automated gate (this environment)

| Check | Result |
| --- | --- |
| Mobile TypeScript | PASS |
| Five-module photo picker tests | PASS |
| Restaurant/Beauty/Autoparts photo tests | PASS |
| Android blocked-permission policy test | PASS |
