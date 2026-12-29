## Who uses this

Customers use Aria to ask questions about Aura Skincare, check their orders, request eligible cancellations, and get help from a human when needed.

The support manager uses it to adjust Aria's voice and response settings, review call transcripts, track common customer issues, and see which calls need follow-up.

## Three choices

1. **How the browser talks to Gemini:** I chose a direct WebSocket connection to Gemini Live using a short-lived token issued by my Next.js backend, instead of sending the audio through the backend or exposing the permanent API key in the browser. This keeps the API key private while avoiding an extra server hop for real-time audio.

2. **How speed changes during a call:** I chose SoundTouchJS to adjust audio playback in the browser instead of restarting the Gemini session whenever the speed changes. This lets the speed change from 0.7x to 1.3x without interrupting the conversation, while preserving the speaker's pitch. Voice selection is different and takes effect from the next call.

3. **Where cancellation rules are checked:** I chose to enforce cancellation rules on the server using PostgreSQL, instead of trusting the AI to decide whether an order can be cancelled. The backend checks that the customer has verified the order, confirmed the cancellation, and that the order is still in `Processing` status before updating it.

## One thing the AI got wrong

During development, the initial implementation added an `updated_at` column to the calls table but did not account for the database-initialization flag being cached across warm Next.js runtimes. I noticed this when opening Call History produced a PostgreSQL error saying that the column did not exist. I fixed it by adding schema-version tracking so the application can detect when the database schema needs to be initialized again. This fix is recorded in commit `56e7ba4`.

## What breaks first at 50 calls

The PostgreSQL database connection capacity and write performance are the first areas I expect to become a problem. Each active call saves its transcript approximately every 700 milliseconds, which means 50 simultaneous calls could generate around 70 transcript writes per second, even before order lookups and call finalization. I would first load-test the database, move transcript turns into separate records instead of repeatedly rewriting the full JSONB transcript, and use queued or batched writes to reduce database pressure.
