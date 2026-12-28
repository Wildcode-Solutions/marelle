-- Mots pièges proposés avec les bonnes réponses dans la banque de mots des textes à trous.
ALTER TABLE questions
ADD COLUMN distractors TEXT NOT NULL DEFAULT '[]';

-- Les questions libres ne sont plus proposées. On les archive au lieu de les supprimer :
-- une suppression effacerait aussi les réponses et la progression des élèves (ON DELETE CASCADE).
UPDATE questions
SET status = 'archived', updated_at = CURRENT_TIMESTAMP
WHERE COALESCE(response_kind, kind) = 'short_answer' AND status <> 'archived';
