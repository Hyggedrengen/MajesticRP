
import { Events } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';
import { buildRoleAuditLines } from '../utils/logging/logEmbeds.js';

export default {
  name: Events.GuildRoleCreate,
  once: false,

  async execute(role) {
    try {
      if (!role.guild) return;

      logger.info(
        `[ROLE CREATE] Event fired! Role: "${role.name}" | ID: ${role.id} | Server: ${role.guild.name}`
      );

      // Behold den normale logning af nye roller
      try {
        const lines = buildRoleAuditLines(role);

        await logEvent({
          client: role.client,
          guildId: role.guild.id,
          eventType: EVENT_TYPES.ROLE_CREATE,
          data: {
            title: 'Role Created',
            headline: `${role.toString()} was created`,
            lines,
          },
        });
      } catch (error) {
        logger.error('[ROLE CREATE] Error logging role creation:', error);
      }

      // Slet kun den nyoprettede Whitelisted-rolle
      if (role.name !== 'Whitelisted') return;

      logger.info(
        `[ROLE CREATE] Whitelisted detected! Attempting deletion of ${role.id}`
      );

      if (role.managed) {
        logger.error('[ROLE CREATE] Cannot delete: role is managed.');
        return;
      }

      const botMember = await role.guild.members.fetchMe();

      if (!botMember.permissions.has('ManageRoles')) {
        logger.error(
          '[ROLE CREATE] Cannot delete: bot is missing Manage Roles permission.'
        );
        return;
      }

      if (!role.editable) {
        logger.error(
          '[ROLE CREATE] Cannot delete: role is not editable. Check role hierarchy.'
        );
        return;
      }

      await role.delete(
        'Automatically deleting newly created Whitelisted role'
      );

      logger.info(
        `[ROLE CREATE] SUCCESS! Deleted Whitelisted role ${role.id} in ${role.guild.name}`
      );

    } catch (error) {
      logger.error('[ROLE CREATE] DELETION FAILED:', error);
    }
  },
};
