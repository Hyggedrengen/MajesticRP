import { Events } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';
import { buildRoleAuditLines } from '../utils/logging/logEmbeds.js';

export default {
  name: Events.GuildRoleCreate,
  once: false,

  async execute(role) {
    logger.info(
      `[ROLE CREATE EVENT] Detected role: ${role.name} (${role.id}) in ${role.guild?.name}`
    );

    try {
      if (!role.guild) return;

      // Log oprettelsen af rollen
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
        logger.error('Error logging role creation:', error);
      }

      // Slet kun den nye rolle med navnet Whitelisted
      if (role.name !== 'Whitelisted' || role.managed) return;

      const guild = role.guild;

      try {
        const botMember =
          guild.members.me ?? await guild.members.fetchMe();

        if (!botMember.permissions.has('ManageRoles')) {
          logger.error(
            `Cannot delete Whitelisted role in ${guild.name}: missing Manage Roles permission`
          );
          return;
        }

        if (role.position >= botMember.roles.highest.position) {
          logger.error(
            `Cannot delete Whitelisted role in ${guild.name}: role hierarchy issue`
          );
          return;
        }

        await role.delete(
          'Automatically deleting newly created Whitelisted role'
        );

        logger.info(
          `Deleted newly created Whitelisted role (${role.id}) in ${guild.name}`
        );
      } catch (error) {
        logger.error(
          `Failed to delete Whitelisted role in ${guild.name}:`,
          error
        );
      }
    } catch (error) {
      logger.error('Error in roleCreate event:', error);
    }
  },
};
