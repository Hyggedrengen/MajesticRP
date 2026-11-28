
import { Events, PermissionsBitField } from 'discord.js';
import { logger } from '../utils/logger.js';

export default {
  name: Events.GuildRoleCreate,
  once: false,

  async execute(role) {
    if (role.name !== 'Whitelisted') return;

    const guild = role.guild;

    try {
      logger.info(`[WHITELISTED] Processing role ${role.id}`);

      if (role.managed) {
        logger.error('[WHITELISTED] Cannot edit managed role.');
        return;
      }

      const botMember = await guild.members.fetchMe();

      if (!botMember.permissions.has(PermissionsBitField.Flags.ManageRoles)) {
        logger.error('[WHITELISTED] Bot is missing Manage Roles permission.');
        return;
      }

      if (!role.editable) {
        logger.error('[WHITELISTED] Role is above the bot in role hierarchy.');
        return;
      }

      // Fjern alle permissions fra rollen
      await role.setPermissions(
        new PermissionsBitField(0n),
        'Removing all permissions from Whitelisted role'
      );

      logger.info('[WHITELISTED] All permissions removed.');

      // Hent alle serverens medlemmer
      const members = await guild.members.fetch();

      let added = 0;
      let failed = 0;

      for (const member of members.values()) {
        try {
          if (member.roles.cache.has(role.id)) continue;

          await member.roles.add(
            role,
            'Automatically assigning Whitelisted role to all members'
          );

          added++;
        } catch (error) {
          failed++;
          logger.error(
            `[WHITELISTED] Could not assign role to ${member.user.tag}:`,
            error
          );
        }
      }

      logger.info(
        `[WHITELISTED] Finished. Added: ${added}, failed: ${failed}, total: ${members.size}`
      );

    } catch (error) {
      logger.error('[WHITELISTED] Error:', error);
    }
  },
};
