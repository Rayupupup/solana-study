use anyhow::Result;
use solana_client::nonblocking::rpc_client::RpcClient;
use solana_sdk::{
    instruction::{AccountMeta, Instruction},
    pubkey::Pubkey,
    signature::{read_keypair_file, Keypair, Signer},
    system_program,
    sysvar::rent::id as RENT_SYSVAR_ID,
    transaction::Transaction,
};
use std::str::FromStr;

const RPC_URL: &str = "https://api.devnet.solana.com";
const PROGRAM_ID_STR: &str = "89nQCvYRhXbQWxeFb1GBc6WVAWRLFyHxW1vivc3C1Un9";

async fn save(rpc: &RpcClient, wallet: &Keypair, data: &[u8]) -> Result<()> {
    let program_id = Pubkey::from_str(PROGRAM_ID_STR)?;
    let (data_pubkey, _) =
        Pubkey::find_program_address(&[&wallet.pubkey().to_bytes()], &program_id);
    let ix = Instruction {
        program_id,
        accounts: vec![
            AccountMeta::new(wallet.pubkey(), true),
            AccountMeta::new(data_pubkey, false),
            AccountMeta::new_readonly(system_program::id(), false),
            AccountMeta::new_readonly(RENT_SYSVAR_ID(), false),
        ],
        data: data.to_vec(),
    };
    let bh = rpc.get_latest_blockhash().await?;
    let tx = Transaction::new_signed_with_payer(&[ix], Some(&wallet.pubkey()), &[wallet], bh);
    rpc.send_and_confirm_transaction(&tx).await?;
    Ok(())
}

async fn load(rpc: &RpcClient, wallet: &Keypair) -> Result<Vec<u8>> {
    let program_id = Pubkey::from_str(PROGRAM_ID_STR)?;
    let (data_pubkey, _) =
        Pubkey::find_program_address(&[&wallet.pubkey().to_bytes()], &program_id);
    let data = rpc.get_account_data(&data_pubkey).await?;
    Ok(data)
}

#[tokio::main]
async fn main() -> Result<()> {
    let rpc = RpcClient::new(RPC_URL.to_string());
    let wallet = read_keypair_file("../../target/deploy/pxsol_ss-keypair.json")
        .map_err(|e| anyhow::anyhow!(e.to_string()))?;
    let _ = rpc
        .request_airdrop(&wallet.pubkey(), 1_000_000_000)
        .await;
    save(&rpc, &wallet, b"I am started to learning Solana.").await?;
    println!("{}", String::from_utf8(load(&rpc, &wallet).await?)?);
    save(&rpc, &wallet, "From getting started to giving up.".as_bytes()).await?;
    println!("{}", String::from_utf8(load(&rpc, &wallet).await?)?);
    Ok(())
}
