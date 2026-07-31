import { CHANCE, CHANNELS, CHICKEN, INTERACTION, MESSAGES } from '../../../coop.mjs';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import TemporaryMessages from '../../activity/maintenance/temporaryMessages.mjs';
import Items from "coop-shared/services/items.mjs";

const halflifeicon = '💔';
const liveIcon = '❤️';
const slapIcon = '🫱';
const petIcon = '🖐️';

const stunnedConfigKey = `fox_stunned`;

// Urls for the gifs TODO
const regularUrl = "";
// slap urls
const biteUrl = "";
const stunnedUrl = "";
const dodgeUrl = "";
const lastHeartSlapUrl = "";
// pet urls
const bringGiftsUrl = "";
const sitNextUrl = "";
const loveUrl = "";
// After no more hearts left, use sleep gif url
const foxSleepingUrl = "";

export default class FoxHuntMinigame {


    static async onInteraction(interaction) {
        try {
            // Foxhunt safeguards
            const isFoxhuntAction = (interaction.customId === 'slap_fox' || interaction.customId === 'pet_fox');
            if (!isFoxhuntAction) return false;

            // check not stunned
            const isStunned = await CHICKEN.getConfigVal(stunnedConfigKey);

            // If fox is currently stunned
            if (isStunned) {
                // Check should fox recover now (8secs elapsed)
                // ?ISO8601 timestamp (null if not edited)
                const lastEditDate = interaction.message.edited_timestamp
                const dateThen = new Date(lastEditDate);
                const dateNow = new Date();
                const shouldRecover = ((dateNow - dateThen) / 1000) > 8;
                
                if (shouldRecover) {
                    // Should recover, set the regular gif back and reset db value
                    await interaction.message.edit(`${regularUrl}`);
                    await CHICKEN.setConfig(stunnedConfigKey, false);
                    // no return, proceed with processing the interaction
                }
                else {
                    // 9% chance of giving user 1 point
                    const stunnedOutcomes = [
                        () => this.rewardStun(interaction),
                        () => INTERACTION.reply(interaction, '✨🦊💫')
                    ];
                    const stunnedWeights = [10, 100];

                    // Pick a stunned outcome and immediately return it
                    return await CHANCE.weighted(stunnedOutcomes, stunnedWeights)();
                }
            }

            // Consumes hearts for each interaction
            const heartStatus = await this.canConsumeHeart(interaction);
            if (!heartStatus.canConsume)
            {
                await interaction.message.edit(`${foxSleepingUrl}`);
                return await INTERACTION.reply(interaction, 'The fox is sleeping now');
            }

            // If after consuming a heart, there is 0 left and user has slapped the fox
            if (interaction.customId === 'slap_fox' && heartStatus.lastHeart)
                return await this.lastHeartSlap(interaction);

            // Define possible outcomes for each interaction
            let outcomes = [];
            let weights = [];

            if (interaction.customId === 'slap_fox') {
                outcomes = [
                    () => this.stunFox(interaction),
                    () => this.bite(interaction),
                    () => this.dodgeSlap(interaction)
                ];
                weights = [30, 50, 100];
            }
            
            if (interaction.customId === 'pet_fox') {
                outcomes = [
                    () => this.reward(interaction),
                    () => this.showLove(interaction),
                    () => this.sitNextTo(interaction)
                ];
                weights = [10, 100, 100];
            }

            // Select a single outcome
            const action = CHANCE.weighted(outcomes, weights);
            return await action();

        } catch(e) {
            console.error(e);
            console.log('Above error related to foxhunt reaction handler');
            return await INTERACTION.reply(interaction, 'The fox ran from you!');
        }
    };


    static async dodgeSlap(interaction) {
        
        await interaction.message.edit(`${dodgeUrl}`);

        return await INTERACTION.reply(interaction, 'The fox dodges your slap!');
    };

    static async bite(interaction) {
        await Items.subtract(interaction.user.id, 'COOP_POINT', 1, 'Fox bite');

        await interaction.message.edit(`${biteUrl}`);

        return await INTERACTION.reply(interaction, 'Careful the 🦊 bites. -1 Points!');
    };

    // During stun, interactions have very small chance of giving user a point
    // This aims to negate the bite functions point substraction
    static async rewardStun(interaction) {
        await Items.add(interaction.user.id, 'COOP_POINT', 1, 'Fox stunned reward');
        return await INTERACTION.reply(interaction, 'You help the stunned 🦊 +1 Points!');
    };

    // Adds sparkles to the fox message and stuns the fox, preventing actions for 8 seconds
    static async stunFox(interaction) {
        // Respond to interaction
        await INTERACTION.reply(interaction, 'You stunned the fox! ✨🦊💫');

        // Update gif with stunned version
        await interaction.message.edit(`${stunnedUrl}`);

        // set the db value to true
        await CHICKEN.setConfig(stunnedConfigKey, true);
    };

    // If the user slaps on last heart, reward 10 points
    static async lastHeartSlap(interaction) {
        await Items.add(interaction.user.id, 'COOP_POINT', 10, 'Fox last heart slap');

        await interaction.message.edit(`${lastHeartSlapUrl}`);

        return await INTERACTION.reply(interaction, '🦊 dropped a treasure 💎 +10 Points!');
    };

    static async canConsumeHeart(interaction) {
        const rows = TemporaryMessages.getType("foxhunt_hearts");
        const msg = MESSAGES.getByLink(rows[0].message_link);
        if (!msg)
            throw new Error('Foxhunt heart message failed to fetch with a link!');

        let { fullLives, halfLives } = this.countLives(msg.content);
        if (fullLives == 0) return { canConsume: false, lastHeart: false };
        // Check if it was the last full heart
        const lastHeart = (fullLives === 1);
        fullLives--;
        halfLives++;
        await msg.edit(`${liveIcon.repeat(fullLives)}${halflifeicon.repeat(halfLives)}`);
        return { canConsume: true, lastHeart };
    };

    static countLives(str) {
        const halfLivesRegex = new RegExp('💔', "g");
        const fullLivesRegex = new RegExp('❤️', "g");
        const fullLives = (str.match(fullLivesRegex) || []).length;
        const halfLives = (str.match(halfLivesRegex) || []).length;
        return { fullLives, halfLives };
    };


    // 2 of the possible petting interaction responses
    static async showLove(interaction) {
        await interaction.message.edit(`${loveUrl}`);

        return await INTERACTION.reply(interaction, 'The fox loves you ❤️');
    };

    static async sitNextTo(interaction) {

        await interaction.message.edit(`${sitNextUrl}`);
        return await INTERACTION.reply(interaction, 'The fox sits next to you!');
    };

    // Get all stolen eggs from database and give them to the user
    static async reward(interaction) {
        let rewardStrings = []

        await Promise.all(
            ['AVERAGE_EGG', 'RARE_EGG', 'LEGENDARY_EGG', 'TOXIC_EGG'].map(async (rarity) => {
                const stolenKey = `stolen_${rarity.toLowerCase()}`;
                const eggCount = await CHICKEN.getConfigVal(stolenKey);
                if (eggCount > 0) {
                    await Items.add(interaction.user.id, rarity, eggCount, `FOXHUNT_REWARD_${rarity}`);
                    await CHICKEN.setConfig(stolenKey, 0);
                    rewardStrings.push(`${rarity}: ${eggCount}`);
                }
            })
        );

        const rewardMessage = rewardStrings.length > 0
            ? `The fox brings you gifts...\n${rewardStrings.join('\n')}`
            : 'The fox is feeling generous!';

        await interaction.message.edit(`${bringGiftsUrl}`);
        
        return await INTERACTION.reply(interaction, rewardMessage);
    };

    static async run() {
        console.log('running fox hunt minigame');

        // reset or create config value for stunned state
        await CHICKEN.setConfig(stunnedConfigKey, false);

        const lives = CHANCE.natural({ min: 3, max: 12 });
        const msgHearts = await CHANNELS._send('TALK', `${liveIcon.repeat(lives)}`);
        const msgGif = await CHANNELS._send('TALK', `${regularUrl}`);
        msgGif.edit({ components: [
            new ActionRowBuilder().addComponents([
                new ButtonBuilder()
                    .setEmoji(petIcon)
                    .setLabel("Pet")
                    .setCustomId('pet_fox')
                    .setStyle(ButtonStyle.Primary),
                new ButtonBuilder()
                    .setEmoji(slapIcon)
                    .setLabel("Slap")
                    .setCustomId('slap_fox')
                    .setStyle(ButtonStyle.Danger),
            ])]
        });

        // Ensure message is stored in database for clear up.
        // The main hearts message
        TemporaryMessages.add(msgHearts, 30 * 60, "foxhunt_hearts");

        // The fox GIF with the action row buttons on it
        TemporaryMessages.add(msgGif, 30 * 60);

    };

};