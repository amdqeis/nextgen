ALTER TABLE children DROP CONSTRAINT children_rt_check;
ALTER TABLE children ADD CONSTRAINT children_rt_check CHECK (rt >= 0);
