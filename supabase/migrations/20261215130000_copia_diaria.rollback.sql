-- Desfaz a cópia diária: tira o agendamento e a função. As cópias já guardadas ficam (podem ser úteis);
-- para apagá-las também: delete from private.workspace_backup where motivo = 'cópia diária automática';
select cron.unschedule('consultoria_copia_diaria');
drop function if exists private.copia_diaria_workspace();
