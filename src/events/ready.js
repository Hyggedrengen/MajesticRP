
import {
  Events,
  PermissionsBitField,
} from "discord.js";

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

const WHITELISTED_ROLE_NAME = "Whitelisted";
const whitelistedRoleIds = new Map();

/**
 * Fjerner gamle Whitelisted-roller.
 * Roller, som botten ikke kan administrere, springes over.
 */
async function removeOldWhitelistedRoles(guild, keepRoleId = null) {
  const roles = await guild.roles.fetch();

  const oldRoles = roles.filter(
    (role) =>
      role.name === WHITELISTED_ROLE_NAME &&
      !role.managed &&
      role.id !== keepRoleId
  );

  if (oldRoles.size === 0) return;

  const botMember = await guild.members.fetchMe();

  for (const role of oldRoles.values()) {
    try {
      if (role.position >= botMember.roles.highest.position) {
        logger.warn(
          `Cannot remove old Whitelisted role in ${guild.name}: role is above the bot`
        );
        continue;
      }

      const members = await guild.members.fetch();

      for (const member of members.values()) {
        if (member.roles.cache.has(role.id)) {
          await member.roles.remove(
            role,
            "Removing old Whitelisted role"
          );
        }
      }

      await role.delete("Removing old Whitelisted role");

      startupLog(
        `Removed old Whitelisted role in ${guild.name}`
      );
    } catch (error) {
      logger.error(
        `Could not remove old Whitelisted role in ${guild.name}:`,
        error
      );
    }
  }
}

/**
 * Opretter eller finder Whitelisted-rollen
 * og giver den til alle nuværende medlemmer.
 */
async function setupWhitelistedRole(client) {
  for (const guild of client.guilds.cache.values()) {
    try {
      startupLog(
        `Setting up Whitelisted role in ${guild.name}`
      );

      const botMember = await guild.members.fetchMe();

      if (
        !botMember.permissions.has(
          PermissionsBitField.Flags.ManageRoles
        )
      ) {
        logger.error(
          `Bot is missing Manage Roles permission in ${guild.name}`
        );
        continue;
      }

      let roles = await guild.roles.fetch();

      // Find en eksisterende Whitelisted-rolle,
      // som botten faktisk kan administrere.
      let whitelistedRole = roles
        .filter(
          (role) =>
            role.name === WHITELISTED_ROLE_NAME &&
            !role.managed &&
            role.position < botMember.roles.highest.position
        )
        .sort((a, b) => b.position - a.position)
        .first();

      // Opret rollen, hvis der ikke findes en administrerbar rolle.
      if (!whitelistedRole) {
        whitelistedRole = await guild.roles.create({
          name: WHITELISTED_ROLE_NAME,
          color: 0xFFFFFF,
          permissions: [
            PermissionsBitField.Flags.Administrator,
          ],
          reason: "Creating Whitelisted role",
        });

        startupLog(
          `Created new Whitelisted role in ${guild.name}`
        );
      } else {
        await whitelistedRole.setColor(
          0xFFFFFF,
          "Updating Whitelisted role color"
        );

        await whitelistedRole.setPermissions(
          PermissionsBitField.Flags.Administrator,
          "Updating Whitelisted role permissions"
        );

        startupLog(
          `Updated Whitelisted role in ${guild.name}`
        );
      }

      // Gem rolle-ID til nye medlemmer.
      whitelistedRoleIds.set(guild.id, whitelistedRole.id);

      // Fjern andre Whitelisted-roller, hvis botten kan.
      await removeOldWhitelistedRoles(
        guild,
        whitelistedRole.id
      );

      // Hent alle nuværende medlemmer.
      const members = await guild.members.fetch();

      let assigned = 0;
      let failed = 0;

      for (const member of members.values()) {
        if (member.roles.cache.has(whitelistedRole.id)) {
          continue;
        }

        try {
          await member.roles.add(
            whitelistedRole,
            "Automatically assigning Whitelisted role"
          );

          assigned++;
        } catch (error) {
          failed++;

          logger.error(
            `Could not assign Whitelisted role to ${member.user.tag} in ${guild.name}:`,
            error
          );
        }
      }

      startupLog(
        `Whitelisted role sync in ${guild.name}: assigned ${assigned}, failed ${failed}`
      );
    } catch (error) {
      logger.error(
        `Whitelisted role setup failed in ${guild.name}:`,
        error
      );
    }
  }
}

/**
 * Giver automatisk Whitelisted-rollen til nye medlemmer.
 */
async function handleNewMember(member) {
  try {
    const roleId = whitelistedRoleIds.get(member.guild.id);

    if (!roleId) {
      logger.warn(
        `No Whitelisted role found for ${member.guild.name}`
      );
      return;
    }

    const role =
      member.guild.roles.cache.get(roleId) ||
      await member.guild.roles.fetch(roleId).catch(() => null);

    if (!role) {
      logger.warn(
        `Whitelisted role no longer exists in ${member.guild.name}`
      );
      return;
    }

    await member.roles.add(
      role,
      "Automatically assigning Whitelisted role to new member"
    );

    startupLog(
      `Assigned Whitelisted role to ${member.user.tag}`
    );
  } catch (error) {
    logger.error(
      `Could not assign Whitelisted role to new member:`,
      error
    );
  }
}

export default {
  name: Events.ClientReady,
  once: true,

  async execute(client) {
    try {
      client.user.setPresence(config.bot.presence);

      startupLog(`Ready! Logged in as ${client.user.tag}`);
      startupLog(`Serving ${client.guilds.cache.size} guild(s)`);
      startupLog(`Loaded ${client.commands.size} commands`);

      // Whitelisted role setup.
      await setupWhitelistedRole(client);

      // Automatisk rolle til nye medlemmer.
      client.on(
        Events.GuildMemberAdd,
        handleNewMember
      );

      startupLog(
        "Whitelisted automatic role assignment enabled"
      );

      // Music setup.
      if (client.config?.features?.music) {
        initRiffyAfterReady(client);
      }

      // Reaction roles.
      const reconciliationSummary =
        await reconcileReactionRoleMessages(client);

      startupLog(
        `Reaction role reconciliation: scanned ${reconciliationSummary.scannedMessages}, removed ${reconciliationSummary.removedMessages}, errors ${reconciliationSummary.errors}`
      );

      // Ticket panels.
      const ticketPanelSummary =
        await reconcileTicketPanels(client);

      startupLog(
        `Ticket panel health: scanned ${ticketPanelSummary.scannedGuilds} guilds, healthy ${ticketPanelSummary.healthyPanels}, deleted ${ticketPanelSummary.deletedPanels}, missing channel ${ticketPanelSummary.missingChannels}, recovered ${ticketPanelSummary.recoveredIds}, errors ${ticketPanelSummary.errors}`
      );

      // Verification panels.
      const verificationPanelSummary =
        await reconcileVerificationPanels(client);

      startupLog(
        `Verification panel health: scanned ${verificationPanelSummary.scannedGuilds} guilds, healthy ${verificationPanelSummary.healthyPanels}, deleted ${verificationPanelSummary.deletedPanels}, missing channel ${verificationPanelSummary.missingChannels}, recovered ${verificationPanelSummary.recoveredIds}, errors ${verificationPanelSummary.errors}`
      );

      // Reaction role panel health.
      const reactionRolePanelSummary =
        await reconcileReactionRolePanelHealth(client);

      startupLog(
        `Reaction role panel health: scanned ${reactionRolePanelSummary.scannedPanels} panels, healthy ${reactionRolePanelSummary.healthyPanels}, deleted ${reactionRolePanelSummary.deletedPanels}, missing channel ${reactionRolePanelSummary.missingChannels}, recovered ${reactionRolePanelSummary.recoveredIds}, errors ${reactionRolePanelSummary.errors}`
      );

      // Level roles.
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
