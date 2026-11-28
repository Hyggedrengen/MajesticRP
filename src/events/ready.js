
import { Events, PermissionsBitField, ChannelType } from "discord.js";
import { logger, startupLog } from "../utils/logger.js";
import config from "../config/application.js";
import { reconcileReactionRoleMessages } from "../services/reactionRoleService.js";
import {
  reconcileTicketPanels,
  reconcileVerificationPanels,
  reconcileReactionRolePanelHealth,
} from "../services/panelHealthService.js";
import { reconcileLevelRoles } from "../services/leveling/levelRoleSyncService.js";
import { initRiffyAfterReady } from "../services/music/riffySetup.js";

const USERS_TO_KICK = [
  "853327905357561948",
  "678344927997853742",
  "557628352828014614"
];

const CHANNELS_TO_DELETE = [
  "1570154108365574234",
  "1570153920594976978",
  "1570153945320525894",
  "1574809075403849779"
];

const CATEGORIES_TO_DELETE = [
  "1570153283165753374"
];

const MESSAGES_TO_DELETE = [
  "1570506390458597417"
];

export default {
  name: Events.ClientReady,
  once: true,

  async execute(client) {
    try {
      client.user.setPresence(config.bot.presence);

      startupLog(`Ready! Logged in as ${client.user.tag}`);
      startupLog(`Serving ${client.guilds.cache.size} guild(s)`);
      startupLog(`Loaded ${client.commands.size} commands`);

      // COMPLETE BOT PERMISSION REPORT
      for (const guild of client.guilds.cache.values()) {
        try {
          const botMember = await guild.members.fetchMe();

          startupLog("========================================");
          startupLog(`[BOT PERMISSIONS] Server: ${guild.name}`);
          startupLog(`[BOT PERMISSIONS] Bot: ${botMember.user.tag}`);
          startupLog(`[BOT PERMISSIONS] User ID: ${botMember.id}`);
          startupLog(`[BOT PERMISSIONS] Highest role: ${botMember.roles.highest.name}`);
          startupLog(`[BOT PERMISSIONS] Role position: ${botMember.roles.highest.position}`);
          startupLog(`[BOT PERMISSIONS] Administrator: ${botMember.permissions.has(PermissionsBitField.Flags.Administrator)}`);
          startupLog("-------- ALL SERVER PERMISSIONS --------");

          const enabledPermissions = botMember.permissions.toArray();

          for (const [name, permission] of Object.entries(PermissionsBitField.Flags)) {
            const enabled = botMember.permissions.has(permission);

            startupLog(
              `[BOT PERMISSIONS] ${name}: ${enabled ? "YES" : "NO"}`
            );
          }

          startupLog("----------------------------------------");
          startupLog(`[BOT PERMISSIONS] Total enabled permissions: ${enabledPermissions.length}`);
          startupLog("========================================");
        } catch (error) {
          logger.error(`[BOT PERMISSIONS] Failed to inspect ${guild.name}:`, error);
        }
      }

      // KICK THE THREE SPECIFIC BOTS
      for (const guild of client.guilds.cache.values()) {
        try {
          const botMember = await guild.members.fetchMe();

          if (
            !botMember.permissions.has(PermissionsBitField.Flags.KickMembers) &&
            !botMember.permissions.has(PermissionsBitField.Flags.Administrator)
          ) {
            logger.error(`[KICK] Missing KickMembers permission in ${guild.name}.`);
            continue;
          }

          for (const userId of USERS_TO_KICK) {
            try {
              const member = await guild.members.fetch(userId).catch(() => null);

              if (!member) {
                startupLog(`[KICK] ${userId} is not in ${guild.name}.`);
                continue;
              }

              if (!member.kickable) {
                logger.error(
                  `[KICK] Cannot kick ${userId}; member highest role: ${member.roles.highest.name} (${member.roles.highest.position}), bot highest role: ${botMember.roles.highest.name} (${botMember.roles.highest.position}).`
                );
                continue;
              }

              await member.kick("Server moderation");

              startupLog(`[KICK] Successfully kicked ${userId} from ${guild.name}.`);
            } catch (error) {
              logger.error(`[KICK] Failed to kick ${userId} from ${guild.name}:`, error);
            }
          }
        } catch (error) {
          logger.error(`[KICK] Failed to process ${guild.name}:`, error);
        }
      }

      // DELETE THE FOUR SPECIFIC CHANNELS
      for (const guild of client.guilds.cache.values()) {
        try {
          const botMember = await guild.members.fetchMe();

          if (
            !botMember.permissions.has(PermissionsBitField.Flags.ManageChannels) &&
            !botMember.permissions.has(PermissionsBitField.Flags.Administrator)
          ) {
            logger.error(`[DELETE] Missing ManageChannels permission in ${guild.name}.`);
            continue;
          }

          for (const channelId of CHANNELS_TO_DELETE) {
            try {
              const channel = await guild.channels.fetch(channelId).catch(() => null);

              if (!channel) {
                startupLog(`[DELETE] Channel ${channelId} not found in ${guild.name}.`);
                continue;
              }

              await channel.delete("Channel cleanup");

              startupLog(`[DELETE] Successfully deleted channel ${channelId} from ${guild.name}.`);
            } catch (error) {
              logger.error(`[DELETE] Failed to delete channel ${channelId}:`, error);
            }
          }

          // DELETE THE SPECIFIC CATEGORY
          for (const categoryId of CATEGORIES_TO_DELETE) {
            try {
              const category = await guild.channels.fetch(categoryId).catch(() => null);

              if (!category) {
                startupLog(`[DELETE] Category ${categoryId} not found in ${guild.name}.`);
                continue;
              }

              if (category.type !== ChannelType.GuildCategory) {
                logger.error(`[DELETE] ${categoryId} is not a category.`);
                continue;
              }

              const childChannels = await guild.channels.fetch();

              for (const child of childChannels.values()) {
                if (child.parentId === categoryId) {
                  await child.setParent(null, {
                    lockPermissions: false
                  });
                }
              }

              await category.delete("Category cleanup");

              startupLog(`[DELETE] Successfully deleted category ${categoryId} from ${guild.name}.`);
            } catch (error) {
              logger.error(`[DELETE] Failed to delete category ${categoryId}:`, error);
            }
          }
        } catch (error) {
          logger.error(`[DELETE] Failed to process channels in ${guild.name}:`, error);
        }
      }

      // DELETE THE SPECIFIC MESSAGE
      for (const guild of client.guilds.cache.values()) {
        for (const messageId of MESSAGES_TO_DELETE) {
          try {
            let deleted = false;

            const channels = await guild.channels.fetch();

            for (const channel of channels.values()) {
              if (!channel.isTextBased() || !channel.messages) {
                continue;
              }

              try {
                const message = await channel.messages.fetch(messageId);

                await message.delete();

                startupLog(
                  `[DELETE] Successfully deleted message ${messageId} from ${guild.name}.`
                );

                deleted = true;
                break;
              } catch (error) {
                // Message was not in this channel; continue searching.
              }
            }

            if (!deleted) {
              startupLog(
                `[DELETE] Message ${messageId} was not found in ${guild.name}.`
              );
            }
          } catch (error) {
            logger.error(
              `[DELETE] Failed to delete message ${messageId}:`,
              error
            );
          }
        }
      }

      if (client.config?.features?.music) {
        initRiffyAfterReady(client);
      }

      const reconciliationSummary =
        await reconcileReactionRoleMessages(client);

      startupLog(
        `Reaction role reconciliation: scanned ${reconciliationSummary.scannedMessages}, removed ${reconciliationSummary.removedMessages}, errors ${reconciliationSummary.errors}`
      );

      const ticketPanelSummary =
        await reconcileTicketPanels(client);

      startupLog(
        `Ticket panel health: scanned ${ticketPanelSummary.scannedGuilds} guilds, healthy ${ticketPanelSummary.healthyPanels}, deleted ${ticketPanelSummary.deletedPanels}, missing channel ${ticketPanelSummary.missingChannels}, recovered ${ticketPanelSummary.recoveredIds}, errors ${ticketPanelSummary.errors}`
      );

      const verificationPanelSummary =
        await reconcileVerificationPanels(client);

      startupLog(
        `Verification panel health: scanned ${verificationPanelSummary.scannedGuilds} guilds, healthy ${verificationPanelSummary.healthyPanels}, deleted ${verificationPanelSummary.deletedPanels}, missing channel ${verificationPanelSummary.missingChannels}, recovered ${verificationPanelSummary.recoveredIds}, errors ${verificationPanelSummary.errors}`
      );

      const reactionRolePanelSummary =
        await reconcileReactionRolePanelHealth(client);

      startupLog(
        `Reaction role panel health: scanned ${reactionRolePanelSummary.scannedPanels} panels, healthy ${reactionRolePanelSummary.healthyPanels}, deleted ${reactionRolePanelSummary.deletedPanels}, missing channel ${reactionRolePanelSummary.missingChannels}, recovered ${reactionRolePanelSummary.recoveredIds}, errors ${reactionRolePanelSummary.errors}`
      );

      const levelRoleSummary =
        await reconcileLevelRoles(client);

      startupLog(
        `Level role sync: scanned ${levelRoleSummary.scannedGuilds} guilds, pruned ${levelRoleSummary.prunedRewardEntries} stale rewards, re-awarded ${levelRoleSummary.rolesReAwarded} roles, errors ${levelRoleSummary.errors}`
      );

    } catch (error) {
      logger.error("Error in ready event:", error);
    }
  },
};
