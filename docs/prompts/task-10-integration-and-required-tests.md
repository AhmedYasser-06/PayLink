Task 09 is accepted with integration limitations. Update the prompt log and commit it locally, following the assignment's AI attribution requirements.

Do not assume that every TopUpNet callback contains our PayLink reference. Confirm the callback contract with Person 2 before finalizing the integration.

Now proceed with Task 10: Integration and Required Tests.

Inspect the latest available implementations from the other team members and identify what is ready for integration. Connect our Payment and Fees modules to the actual Wallet, Fraud, Biller, Audit and Settings interfaces wherever available.

Verify database compatibility, migration order, shared transactions, payment endpoints, scheduled jobs and callback handling. Run the assignment's required hard-case tests relevant to Person 3.

Do not implement missing teammates' modules or modify shared configuration without approval. If dependencies are unavailable, report the exact blockers rather than creating replacement production implementations.

Keep everything simple and within Person 3's scope. Do not claim successful integration or exactly-once charging without real tests.

Run the final tests, lint and build against the final code. Keep the report and prompt log concise. Ask me before making unclear decisions, committing Task 10 or pushing anything. Stop for review.
