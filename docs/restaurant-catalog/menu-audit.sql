-- Run with a read-only role and a verified TLS connection. Aggregate output only.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '15s';
SET LOCAL lock_timeout = '1s';

SELECT r.country, r.status, r.temporarily_closed, count(*) AS restaurants,
       count(*) FILTER (WHERE u.id IS NULL) AS missing_owner,
       count(*) FILTER (WHERE z.name IS NULL) AS unknown_timezone
FROM restaurants r LEFT JOIN users u ON u.id = r.owner_id
LEFT JOIN pg_timezone_names z ON z.name = r.timezone
GROUP BY 1,2,3 ORDER BY 1,2,3;

WITH clocks AS (
  SELECT r.id, r.country, to_char(now() AT TIME ZONE z.name, 'YYYY-MM-DD') AS today
  FROM restaurants r LEFT JOIN pg_timezone_names z ON z.name = r.timezone
), represented AS (
  SELECT DISTINCT i.restaurant_id, i.dish_model_id
  FROM restaurant_daily_menu_items i
  JOIN restaurant_daily_menus m ON m.id = i.daily_menu_id AND m.restaurant_id = i.restaurant_id
  JOIN clocks c ON c.id = i.restaurant_id AND c.today = m.menu_date
  WHERE i.review_status = 'approved' AND cardinality(i.photos) > 0
)
SELECT c.country, d.review_status, d.is_deleted, d.default_available,
       count(*) AS permanent_rows, count(*) FILTER (WHERE c.id IS NULL) AS orphaned,
       count(*) FILTER (WHERE cardinality(d.photos) = 0) AS no_image,
       count(*) FILTER (WHERE c.today IS NOT NULL AND NOT d.is_deleted AND d.default_available
          AND d.review_status = 'approved' AND cardinality(d.photos) > 0
          AND t.dish_model_id IS NULL) AS eligible_models_without_daily_row
FROM restaurant_dish_models d LEFT JOIN clocks c ON c.id = d.restaurant_id
LEFT JOIN represented t ON t.restaurant_id = d.restaurant_id AND t.dish_model_id = d.id
GROUP BY 1,2,3,4 ORDER BY 1,2,3,4;

WITH daily AS (
 SELECT r.country, i.review_status, i.paused, i.sold_out, m.menu_date,
        to_char(now() AT TIME ZONE z.name, 'YYYY-MM-DD') AS today,
        i.dish_model_id IS NULL AS standalone,
        (r.id IS NULL OR m.restaurant_id IS DISTINCT FROM i.restaurant_id OR
        (i.dish_model_id IS NOT NULL AND d.restaurant_id IS DISTINCT FROM i.restaurant_id)) AS invalid_link
 FROM restaurant_daily_menu_items i
 LEFT JOIN restaurants r ON r.id = i.restaurant_id
 LEFT JOIN pg_timezone_names z ON z.name = r.timezone
 LEFT JOIN restaurant_daily_menus m ON m.id = i.daily_menu_id
 LEFT JOIN restaurant_dish_models d ON d.id = i.dish_model_id
)
SELECT country, review_status, paused, sold_out,
       CASE WHEN today IS NULL OR menu_date IS NULL THEN 'unknown'
            WHEN menu_date < today THEN 'past' WHEN menu_date = today THEN 'today'
            ELSE 'future' END AS service_day,
       count(*) AS daily_rows, count(*) FILTER (WHERE standalone) AS standalone_rows,
       count(*) FILTER (WHERE invalid_link) AS invalid_links
FROM daily GROUP BY 1,2,3,4,5 ORDER BY 1,2,3,4,5;
ROLLBACK;
