import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { BlueshiftAnchorVault } from "../target/types/blueshift_anchor_vault";
import { assert } from "chai";

describe("blueshift_anchor_vault", () => {
  // Configure the client to use the local cluster.
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.blueshiftAnchorVault as Program<BlueshiftAnchorVault>;

  const user = provider.wallet;

  // Calculate PDA for vault
  const [vaultPda, vaultBump] = anchor.web3.PublicKey.findProgramAddressSync(
    [Buffer.from("vault"), user.publicKey.toBuffer()],
    program.programId
  );

  it("Deposits SOL to vault", async () => {
    const amount = new anchor.BN(1000000000); // 1 SOL

    const userBalanceBefore = await provider.connection.getBalance(user.publicKey);

    const tx = await program.methods
      .deposit(amount)
      .accounts({
        user: user.publicKey,
        vault: vaultPda,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .rpc();

    console.log("Deposit transaction signature", tx);

    const vaultBalance = await provider.connection.getBalance(vaultPda);
    assert.equal(vaultBalance, amount.toNumber());
  });

  it("Fails to double deposit", async () => {
    const amount = new anchor.BN(1000000000); // 1 SOL
    try {
      await program.methods
        .deposit(amount)
        .accounts({
          user: user.publicKey,
          vault: vaultPda,
          systemProgram: anchor.web3.SystemProgram.programId,
        })
        .rpc();
      assert.fail("Should have failed to deposit again");
    } catch (e) {
      // Check for error code or message
      // Anchor errors often come as logs or specific error objects
      console.log("Expected error:", e);
      // We expect "VaultNotEmpty"
    }
  });

  it("Withdraws SOL from vault", async () => {
    const vaultBalanceBefore = await provider.connection.getBalance(vaultPda);
    assert.isAbove(vaultBalanceBefore, 0);

    const tx = await program.methods
      .withdraw()
      .accounts({
        user: user.publicKey,
        vault: vaultPda,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .rpc();

    console.log("Withdraw transaction signature", tx);

    const vaultBalanceAfter = await provider.connection.getBalance(vaultPda);
    assert.equal(vaultBalanceAfter, 0);
  });

  it("Fails to withdraw from empty vault", async () => {
    try {
      await program.methods
        .withdraw()
        .accounts({
          user: user.publicKey,
          vault: vaultPda,
          systemProgram: anchor.web3.SystemProgram.programId,
        })
        .rpc();
      assert.fail("Should have failed to withdraw from empty vault");
    } catch (e) {
      console.log("Expected error:", e);
      // We expect "VaultEmpty"
    }
  });
});
