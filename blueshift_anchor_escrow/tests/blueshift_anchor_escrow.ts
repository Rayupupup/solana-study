import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { BlueshiftAnchorEscrow } from "../target/types/blueshift_anchor_escrow";
import {
  createMint,
  createAssociatedTokenAccount,
  mintTo,
  getAccount,
  TOKEN_PROGRAM_ID,
  ASSOCIATED_TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import { assert } from "chai";
import { randomBytes } from "crypto";

describe("blueshift_anchor_escrow", () => {
  // Configure the client to use the local cluster.
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.blueshiftAnchorEscrow as Program<BlueshiftAnchorEscrow>;

  const maker = anchor.web3.Keypair.generate();
  const taker = anchor.web3.Keypair.generate();

  let mintA: anchor.web3.PublicKey;
  let mintB: anchor.web3.PublicKey;

  let makerAtaA: anchor.web3.PublicKey;
  let makerAtaB: anchor.web3.PublicKey;

  let takerAtaA: anchor.web3.PublicKey;
  let takerAtaB: anchor.web3.PublicKey;

  let escrow: anchor.web3.PublicKey;
  let vault: anchor.web3.PublicKey;

  const seed = new anchor.BN(randomBytes(8));
  const depositAmount = new anchor.BN(100);
  const receiveAmount = new anchor.BN(200);

  before(async () => {
    // Airdrop SOL to maker and taker
    await provider.connection.confirmTransaction(
      await provider.connection.requestAirdrop(maker.publicKey, 2 * anchor.web3.LAMPORTS_PER_SOL),
      "confirmed"
    );
    await provider.connection.confirmTransaction(
      await provider.connection.requestAirdrop(taker.publicKey, 2 * anchor.web3.LAMPORTS_PER_SOL),
      "confirmed"
    );

    // Create Mints
    mintA = await createMint(
      provider.connection,
      maker,
      maker.publicKey,
      null,
      6
    );
    mintB = await createMint(
      provider.connection,
      taker,
      taker.publicKey,
      null,
      6
    );

    // Create ATAs
    makerAtaA = await createAssociatedTokenAccount(
      provider.connection,
      maker,
      mintA,
      maker.publicKey
    );
    makerAtaB = await createAssociatedTokenAccount(
      provider.connection,
      maker,
      mintB,
      maker.publicKey
    );
    takerAtaA = await createAssociatedTokenAccount(
      provider.connection,
      taker,
      mintA,
      taker.publicKey
    );
    takerAtaB = await createAssociatedTokenAccount(
      provider.connection,
      taker,
      mintB,
      taker.publicKey
    );

    // Mint tokens
    await mintTo(
      provider.connection,
      maker,
      mintA,
      makerAtaA,
      maker,
      1000
    );
    await mintTo(
      provider.connection,
      taker,
      mintB,
      takerAtaB,
      taker,
      1000
    );

    // Derive Escrow PDA
    [escrow] = anchor.web3.PublicKey.findProgramAddressSync(
      [
        Buffer.from("escrow"),
        maker.publicKey.toBuffer(),
        seed.toArrayLike(Buffer, "le", 8),
      ],
      program.programId
    );

    // Derive Vault PDA (ATA owned by Escrow)
    [vault] = anchor.web3.PublicKey.findProgramAddressSync(
      [
        escrow.toBuffer(),
        TOKEN_PROGRAM_ID.toBuffer(),
        mintA.toBuffer(),
      ],
      ASSOCIATED_TOKEN_PROGRAM_ID
    );
  });

  it("Make Escrow", async () => {
    const tx = await program.methods
      .make(seed, depositAmount, receiveAmount)
      .accounts({
        maker: maker.publicKey,
        mintA: mintA,
        mintB: mintB,
        makerAtaA: makerAtaA,
        escrow: escrow,
        vault: vault,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .signers([maker])
      .rpc();

    console.log("Make transaction signature", tx);

    const escrowAccount = await program.account.escrow.fetch(escrow);
    assert.ok(escrowAccount.maker.equals(maker.publicKey));
    assert.ok(escrowAccount.mintA.equals(mintA));
    assert.ok(escrowAccount.mintB.equals(mintB));
    
    // Check if receive is BN and compare
    // If struct has u64, Anchor returns BN.
    // Ensure we are comparing BN correctly.
    console.log("Escrow Receive (BN):", escrowAccount.receive.toString());
    console.log("Expected Receive (BN):", receiveAmount.toString());
    assert.ok(escrowAccount.receive.eq(receiveAmount));

    const vaultAccount = await getAccount(provider.connection, vault);
    assert.equal(Number(vaultAccount.amount), depositAmount.toNumber());
  });

  it("Take Escrow", async () => {
    const tx = await program.methods
      .take()
      .accounts({
        taker: taker.publicKey,
        maker: maker.publicKey,
        mintA: mintA,
        mintB: mintB,
        takerAtaA: takerAtaA,
        takerAtaB: takerAtaB,
        makerAtaB: makerAtaB,
        escrow: escrow,
        vault: vault,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .signers([taker])
      .rpc();

    console.log("Take transaction signature", tx);

    // Verify balances
    const makerAtaBAccount = await getAccount(provider.connection, makerAtaB);
    assert.equal(Number(makerAtaBAccount.amount), receiveAmount.toNumber());

    const takerAtaAAccount = await getAccount(provider.connection, takerAtaA);
    assert.equal(Number(takerAtaAAccount.amount), depositAmount.toNumber());

    // Verify Escrow account is closed
    try {
      await program.account.escrow.fetch(escrow);
      assert.fail("Escrow account should be closed");
    } catch (e) {
      assert.ok(e.message.includes("Account does not exist") || e.message.includes("Could not find account"));
    }
  });

  it("Refund Escrow", async () => {
    // Create new escrow for refund
    const seedRefund = new anchor.BN(randomBytes(8));
    const [escrowRefund] = anchor.web3.PublicKey.findProgramAddressSync(
      [
        Buffer.from("escrow"),
        maker.publicKey.toBuffer(),
        seedRefund.toArrayLike(Buffer, "le", 8),
      ],
      program.programId
    );

    const [vaultRefund] = anchor.web3.PublicKey.findProgramAddressSync(
        [
          escrowRefund.toBuffer(),
          TOKEN_PROGRAM_ID.toBuffer(),
          mintA.toBuffer(),
        ],
        ASSOCIATED_TOKEN_PROGRAM_ID
      );

    await program.methods
      .make(seedRefund, depositAmount, receiveAmount)
      .accounts({
        maker: maker.publicKey,
        mintA: mintA,
        mintB: mintB,
        makerAtaA: makerAtaA,
        escrow: escrowRefund,
        vault: vaultRefund,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .signers([maker])
      .rpc();

    // Refund
    const tx = await program.methods
      .refund()
      .accounts({
        maker: maker.publicKey,
        mintA: mintA,
        mintB: mintB,
        makerAtaA: makerAtaA,
        escrow: escrowRefund,
        vault: vaultRefund,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .signers([maker])
      .rpc();
    
    console.log("Refund transaction signature", tx);

    // Verify balances (Maker gets back deposit)
    const makerAtaAAccount = await getAccount(provider.connection, makerAtaA);
    assert.equal(Number(makerAtaAAccount.amount), 900);

    // Verify Escrow account is closed
    try {
      await program.account.escrow.fetch(escrowRefund);
      assert.fail("Escrow account should be closed");
    } catch (e) {
        assert.ok(e.message.includes("Account does not exist") || e.message.includes("Could not find account"));
    }
  });
});
