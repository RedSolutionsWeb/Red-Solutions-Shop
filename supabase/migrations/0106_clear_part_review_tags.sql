-- The owner went over the review tags and wants them all cleared. The notes
-- stay on the parts, so the history isn't lost.
update public.parts set pn_needs_review = false where pn_needs_review and is_active;
