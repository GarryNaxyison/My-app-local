WITH enrolled AS (
          SELECT telegram_id, stage AS variant, julianday(created_at) AS start
          FROM learning_events
          WHERE event_id = 'premium-transfer-v1'
            AND stage IN ('premium_transfer_control', 'premium_transfer_offer')
            AND julianday(created_at) + 8 <= julianday(?)
        ), outcomes AS (
          SELECT enrolled.telegram_id, variant,
            MAX(CASE WHEN variant='premium_transfer_offer' AND stage IN ('premium_transfer_shown','premium_transfer_clicked')
              AND julianday(created_at) < start + 7 THEN 1 ELSE 0 END) AS shown,
            MIN(CASE WHEN variant='premium_transfer_offer' AND stage='premium_transfer_clicked'
              AND julianday(created_at) < start + 7 THEN julianday(created_at) END) AS click_at,
            MIN(CASE WHEN stage='premium_transfer_purchased'
              AND julianday(created_at) < start + 7 THEN julianday(created_at) END) AS purchase_at,
            MAX(CASE WHEN stage IN ('today_opened', 'lesson_started', 'answer_submitted',
              'answer_checked', 'retry_submitted', 'review_due', 'transfer_completed',
              'tutor_started', 'tutor_answer_submitted', 'tutor_answer_checked')
              AND julianday(created_at) >= start + 7 THEN 1 ELSE 0 END) AS returned,
            SUM(CASE WHEN stage = 'retry_submitted' AND format = 'voice'
              AND julianday(created_at) < start + 7 THEN 1 ELSE 0 END) AS voice_retries
          FROM enrolled LEFT JOIN learning_events ON learning_events.telegram_id = enrolled.telegram_id
            AND julianday(created_at) >= start AND julianday(created_at) < start + 8
          GROUP BY enrolled.telegram_id, variant
        )
        SELECT variant, COUNT(*) AS learners, COUNT(purchase_at) AS purchasers,
          SUM(returned) AS day_seven_returns, SUM(voice_retries) AS recorded_voice_retries,
          COALESCE(SUM(free_started),0) AS free_started,
          COALESCE(SUM(free_completed),0) AS free_completed,
          COALESCE(SUM(voice_calls),0) AS voice_calls,
          COALESCE(SUM(voice_priced),0) AS voice_priced,
          COALESCE(SUM(voice_credits),0) AS voice_credits,
          SUM(shown) AS shown, COUNT(click_at) AS clicked,
          COUNT(*) FILTER(WHERE purchase_at > click_at) AS after_click
        FROM outcomes LEFT JOIN premium_transfer_outcomes USING(telegram_id) GROUP BY variant ORDER BY variant
