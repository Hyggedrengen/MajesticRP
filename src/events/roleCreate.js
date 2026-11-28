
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

      // Existing role creation logging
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

      // Delete only the newly created Whitelisted role
      if (role.name !== 'Whitelisted' || role.managed) return;

      try {
        const guild = role.guild;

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
          `Failed to delete Whitelisted role in ${role.guild.name}:`,
          error
        );
      }

    } catch (error) {
      logger.error('Error in roleCreate event:', error);
    }
  }
};
