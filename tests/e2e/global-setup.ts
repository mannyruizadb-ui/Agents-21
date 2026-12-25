import { seedFixture } from './helpers/fixture';

export default async function globalSetup() {
  await seedFixture();
}
